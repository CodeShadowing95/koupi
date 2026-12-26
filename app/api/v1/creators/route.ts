import { creatorsHandler } from '@/lib/api-v1/handlers';
import { serveV1 } from '@/lib/api-v1/runtime';
import { preflight } from '@/lib/api-v1/serve';

export const GET = (request: Request) => serveV1(request, ctx => creatorsHandler(new URL(request.url).searchParams, ctx));
export const OPTIONS = preflight;
