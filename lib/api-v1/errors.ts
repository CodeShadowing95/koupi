// Erreurs de l'API publique v1 : toujours { error: { code, message } }, avec un code stable que les clients peuvent tester
// et un message en français. Sans base ni réseau : le middleware l'importe aussi (mode maintenance).

export type ApiErrorCode = 'invalid_parameter' | 'not_found' | 'rate_limited' | 'maintenance' | 'unavailable' | 'internal_error';
export type ApiErrorBody = { error: { code: ApiErrorCode; message: string } };

export function errorBody(code: ApiErrorCode, message: string): ApiErrorBody {
  return { error: { code, message } };
}

/** Résultat d'un traitement : un statut HTTP et un corps JSON. La couche de réponse (serve.ts) ajoute les en-têtes. */
export type ApiResult = { status: number; body: unknown };

export const ok = (body: unknown): ApiResult => ({ status: 200, body });
export const fail = (status: number, code: ApiErrorCode, message: string): ApiResult => ({ status, body: errorBody(code, message) });

/** Adresses de l'API publique. */
export const API_V1_PREFIX = '/api/v1';
export const isApiV1Path = (pathname: string) => pathname === API_V1_PREFIX || pathname.startsWith(`${API_V1_PREFIX}/`);
