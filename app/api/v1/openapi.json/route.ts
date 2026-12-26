import { openApiDocument } from '@/lib/api-v1/openapi';
import { CORS_HEADERS, preflight } from '@/lib/api-v1/serve';
import { siteUrl } from '@/lib/seo';

// Spécification OpenAPI 3.1 de l'API publique. Elle ne touche ni la base ni le catalogue (ADR-0051).
export function GET() {
  return Response.json(openApiDocument(siteUrl()), { headers: { ...CORS_HEADERS, 'Cache-Control': 'public, max-age=300, s-maxage=3600' } });
}
export const OPTIONS = preflight;
