// Route du serveur MCP (ADR-0054) : transport HTTP « streamable » sans état, lecture seule, sans session ni authentification.
// Autour du protocole (géré par @modelcontextprotocol/server) : contrôle de l'en-tête Origin, CORS, limite de débit par IP hachée
// et erreurs JSON-RPC propres. Les dépendances (base, catalogue, horloge) sont passées en paramètre : les tests les remplacent par PGlite.
import { createMcpHandler } from '@modelcontextprotocol/server';
import { clientHash } from '../client';
import { MCP_RULE, consumeRateLimit } from '../rate-limit';
import type { ApiDeps } from '../api-v1/serve';
import { corsHeaders, isOriginAllowed } from './origin';
import { RPC_INTERNAL_ERROR, RPC_SERVER_ERROR, rpcError } from './protocol';
import { buildMcpServer } from './server';

export type McpDeps = ApiDeps & { version: string; allowedOrigins: () => string[] };

const NO_STORE = { 'Cache-Control': 'no-store' };

function reply(status: number, body: unknown, headers: Record<string, string>): Response {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

export function createMcpEndpoint(deps: McpDeps): (request: Request) => Promise<Response> {
  const handler = createMcpHandler(
    () => buildMcpServer(async () => ({ catalog: await deps.getCatalog(), baseUrl: deps.baseUrl(), now: deps.now() }), deps.version),
    { legacy: 'stateless', responseMode: 'json', onerror: error => console.error('mcp', error) },
  );

  return async function mcp(request: Request): Promise<Response> {
    const origin = request.headers.get('origin');
    if (!isOriginAllowed(origin, deps.allowedOrigins())) {
      return reply(403, rpcError(RPC_SERVER_ERROR, 'Origine non autorisée.'), {});
    }
    const cors = corsHeaders(origin, request.headers.get('access-control-request-headers'));
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      // Seules les requêtes POST (les appels) touchent le compteur ; GET et DELETE sont refusés par le protocole (405), sans base.
      if (request.method === 'POST') {
        const salt = deps.salt();
        if (!salt) return reply(503, rpcError(RPC_SERVER_ERROR, 'Le serveur MCP est momentanément indisponible.'), cors);
        // Si le compteur ne répond pas, on sert quand même : une panne de limite de débit ne doit pas couper une lecture publique.
        const limit = await (async () => consumeRateLimit(deps.getDb(), `mcp:${clientHash(request, salt)}`, MCP_RULE, deps.now()))()
          .catch(error => { console.error('mcp rate limit unavailable', error); return null; });
        if (limit && !limit.allowed) {
          return reply(429, rpcError(RPC_SERVER_ERROR, 'Trop de requêtes. Réessaie dans quelques instants.'), { ...cors, 'Retry-After': String(limit.retryAfterSeconds) });
        }
      }
      const response = await handler.fetch(request);
      const headers = new Headers(response.headers);
      for (const [name, value] of Object.entries({ ...NO_STORE, ...cors })) headers.set(name, value);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    } catch (error) {
      console.error('mcp failed', error);
      return reply(500, rpcError(RPC_INTERNAL_ERROR, 'La requête n’a pas pu être traitée.'), cors);
    }
  };
}
