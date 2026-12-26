// Branchement de l'API publique v1 sur le site : base, catalogue en cache, adresse publique. Utilisé par app/api/v1/*.
import { getDb } from '@/db';
import { getCatalog } from '../catalog-server';
import { publicSalt } from '../public-salt';
import { siteUrl } from '../seo';
import type { ApiResult } from './errors';
import type { Context } from './format';
import { serve, type ApiDeps } from './serve';

export const runtimeDeps: ApiDeps = {
  getDb,
  getCatalog,
  salt: publicSalt,
  baseUrl: () => siteUrl(),
  now: () => new Date(),
};

export function serveV1(request: Request, handler: (ctx: Context) => ApiResult | Promise<ApiResult>): Promise<Response> {
  return serve(request, handler, runtimeDeps);
}
