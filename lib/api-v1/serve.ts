// Enveloppe commune des routes de l'API publique v1 : limite de débit par IP hachée, lecture du catalogue public,
// en-têtes de cache et CORS (lecture seule, ouvert à tous), erreurs JSON { error: { code, message } }.
// Les dépendances (base, catalogue, horloge) sont passées en paramètre : les tests de contrat les remplacent par PGlite.
import type { Db } from '@/db';
import { clientHash } from '../client';
import type { Catalog } from '../data';
import { API_RULE, consumeRateLimit } from '../rate-limit';
import { errorBody, type ApiResult } from './errors';
import type { Context } from './format';

export type ApiDeps = {
  getDb: () => Db;
  getCatalog: () => Promise<Catalog>;
  /** Sel du hash d'IP, vide s'il manque. */
  salt: () => string;
  baseUrl: () => string;
  now: () => Date;
};

/** Cache du CDN : le catalogue lui-même est gardé une heure (ADR-0051), cinq minutes de CDN suffisent. */
export const CACHE_CONTROL = 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600';
const NO_STORE = 'no-store';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers': 'Retry-After',
  'Access-Control-Max-Age': '86400',
};

export function respond(result: ApiResult, extra: Record<string, string> = {}): Response {
  const headers = { ...CORS_HEADERS, 'Cache-Control': result.status === 200 ? CACHE_CONTROL : NO_STORE, ...extra };
  return Response.json(result.body, { status: result.status, headers });
}

/** Réponse à la demande préalable d'un navigateur (CORS). */
export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function serve(request: Request, handler: (ctx: Context) => ApiResult | Promise<ApiResult>, deps: ApiDeps): Promise<Response> {
  const salt = deps.salt();
  if (!salt) return respond({ status: 503, body: errorBody('unavailable', 'L’API est momentanément indisponible.') });
  try {
    // Si le compteur ne répond pas, on sert quand même : une panne de limite de débit ne doit pas couper une lecture publique.
    const limit = await (async () => consumeRateLimit(deps.getDb(), `api:${clientHash(request, salt)}`, API_RULE, deps.now()))()
      .catch(error => { console.error('api rate limit unavailable', error); return null; });
    if (limit && !limit.allowed) {
      return respond({ status: 429, body: errorBody('rate_limited', 'Trop de requêtes. Réessaie dans quelques instants.') }, { 'Retry-After': String(limit.retryAfterSeconds) });
    }
    const catalog = await deps.getCatalog();
    return respond(await handler({ catalog, baseUrl: deps.baseUrl(), now: deps.now() }));
  } catch (error) {
    console.error('api v1 failed', error);
    return respond({ status: 500, body: errorBody('internal_error', 'La requête n’a pas pu être traitée.') });
  }
}
