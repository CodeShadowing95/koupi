import { creatorHandler } from '@/lib/api-v1/handlers';
import { serveV1 } from '@/lib/api-v1/runtime';
import { preflight } from '@/lib/api-v1/serve';

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return serveV1(request, ctx => creatorHandler(slug, ctx));
}
export const OPTIONS = preflight;
