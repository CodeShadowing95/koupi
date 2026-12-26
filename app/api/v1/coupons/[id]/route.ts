import { couponHandler } from '@/lib/api-v1/handlers';
import { serveV1 } from '@/lib/api-v1/runtime';
import { preflight } from '@/lib/api-v1/serve';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return serveV1(request, ctx => couponHandler(id, ctx));
}
export const OPTIONS = preflight;
