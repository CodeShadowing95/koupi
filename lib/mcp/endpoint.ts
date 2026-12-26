// Route du serveur MCP (ADR-0054) : transport HTTP « streamable » sans état, lecture seule, sans session ni authentification.
// Autour du protocole (géré par @modelcontextprotocol/server) : contrôle de l'en-tête Origin, CORS, limite de débit par IP hachée
// et erreurs JSON-RPC propres. Les dépendances (base, catalogue, horloge) sont passées en paramètre : les tests les remplacent par PGlite.
import { createMcpHandler } from '@modelcontextprotocol/server';
import { clientHash } from '../client';
import { MCP_RULE, consumeRateLimit } from '../rate-limit';
import type { ApiDeps } from '../api-v1/serve';
import { corsHeaders, isOriginAllowed } from './origin';
import { RPC_INTERNAL_ERROR, RPC_INVALID_REQUEST, RPC_METHOD_NOT_FOUND, RPC_PARSE_ERROR, RPC_SERVER_ERROR, rpcError } from './protocol';
import { buildMcpServer } from './server';

export type McpDeps = ApiDeps & { version: string; allowedOrigins: () => string[] };

/** Méthodes qui ne lisent ni catalogue ni base : seules exemptées de la limite de débit. */
const FREE_METHODS = new Set(['initialize', 'ping', 'tools/list']);
export const isFreeMethod = (method: unknown): boolean => typeof method === 'string' && (FREE_METHODS.has(method) || method.startsWith('notifications/'));

/** Plafond du corps d'une requête : un appel d'outil tient en quelques centaines d'octets. */
export const MCP_MAX_BODY_BYTES = 64 * 1024;

/** Lit le corps en texte, sans dépasser max octets (renvoie null au-delà, sans lire la suite). */
async function readCapped(request: Request, max: number): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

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
      let forwarded = request;
      // Seules les requêtes POST (les appels) sont lues. Le corps est lu ici, plafonné, pour compter les appels d'outils :
      // un lot JSON-RPC (plusieurs appels dans un seul POST) contournerait la limite, il est donc refusé.
      if (request.method === 'POST') {
        const declared = Number(request.headers.get('content-length'));
        if (Number.isFinite(declared) && declared > MCP_MAX_BODY_BYTES) return reply(413, rpcError(RPC_INVALID_REQUEST, 'Requête trop volumineuse.'), cors);
        const body = await readCapped(request, MCP_MAX_BODY_BYTES);
        if (body === null) return reply(413, rpcError(RPC_INVALID_REQUEST, 'Requête trop volumineuse.'), cors);
        let message: unknown;
        try { message = JSON.parse(body); } catch { return reply(400, rpcError(RPC_PARSE_ERROR, 'Parse error: Invalid JSON'), cors); }
        if (Array.isArray(message)) return reply(400, rpcError(RPC_INVALID_REQUEST, 'Les lots de requêtes ne sont pas acceptés : envoie un message par requête.'), cors);

        // Liste explicite des méthodes bon marché, exemptées : tout le reste (appel d'outil, méthode inconnue, resources/*, prompts/*…) compte.
        const method = (message as { method?: unknown } | null)?.method;
        // Un abonnement (subscriptions/listen) est un flux long : refusé, ce serveur n'a rien à pousser.
        if (method === 'subscriptions/listen') return reply(400, { ...rpcError(RPC_METHOD_NOT_FOUND, 'Les abonnements ne sont pas pris en charge par ce serveur.'), id: (message as { id?: unknown }).id ?? null }, cors);
        if (!isFreeMethod(method)) {
          const salt = deps.salt();
          if (!salt) return reply(503, rpcError(RPC_SERVER_ERROR, 'Le serveur MCP est momentanément indisponible.'), cors);
          // Si le compteur ne répond pas, on sert quand même : une panne de limite de débit ne doit pas couper une lecture publique.
          const limit = await (async () => consumeRateLimit(deps.getDb(), `mcp:${clientHash(request, salt)}`, MCP_RULE, deps.now()))()
            .catch(error => { console.error('mcp rate limit unavailable', error); return null; });
          if (limit && !limit.allowed) {
            return reply(429, rpcError(RPC_SERVER_ERROR, 'Trop de requêtes. Réessaie dans quelques instants.'), { ...cors, 'Retry-After': String(limit.retryAfterSeconds) });
          }
        }
        // Le flux du corps est consommé : le SDK reçoit une requête reconstruite à partir du texte déjà lu.
        const headers = new Headers(request.headers);
        headers.delete('content-length');
        forwarded = new Request(request.url, { method: 'POST', headers, body });
      }
      const response = await handler.fetch(forwarded);
      const headers = new Headers(response.headers);
      for (const [name, value] of Object.entries({ ...NO_STORE, ...cors })) headers.set(name, value);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    } catch (error) {
      console.error('mcp failed', error);
      return reply(500, rpcError(RPC_INTERNAL_ERROR, 'La requête n’a pas pu être traitée.'), cors);
    }
  };
}
