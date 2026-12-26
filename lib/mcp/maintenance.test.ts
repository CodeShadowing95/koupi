// Le mode maintenance coupe aussi le serveur MCP, avec une erreur JSON-RPC (ADR-0054). Le middleware lit l'état du site sur
// /api/site-state (stubbé ici) et ne touche jamais la base.
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function middlewareWith(state: { maintenance: boolean; off: string[] }) {
  vi.resetModules(); // l'état du site est gardé en mémoire par le module : on repart de zéro à chaque cas
  const fetchStub = vi.fn(async (_url: unknown) => Response.json(state));
  vi.stubGlobal('fetch', fetchStub);
  const { middleware } = await import('../../middleware');
  return { middleware, fetchStub };
}
const mcpRequest = (method = 'POST') => new NextRequest('https://merkod.test/api/mcp', { method });

afterEach(() => { vi.unstubAllGlobals(); });

describe('serveur MCP et mode maintenance', () => {
  it('répond 503 en JSON-RPC avec Retry-After', async () => {
    const { middleware, fetchStub } = await middlewareWith({ maintenance: true, off: [] });
    const response = await middleware(mcpRequest());
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('600');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Merkod est en pause pour quelques instants.' } });
    expect(String(fetchStub.mock.calls[0][0])).toContain('/api/site-state');
  });

  it('laisse passer la route hors maintenance', async () => {
    const { middleware } = await middlewareWith({ maintenance: false, off: [] });
    const response = await middleware(mcpRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('n’est coupée par aucune page coupée de l’admin', async () => {
    const { middleware } = await middlewareWith({ maintenance: false, off: ['submit', 'feedback', 'creator-space'] });
    expect((await middleware(mcpRequest())).headers.get('x-middleware-next')).toBe('1');
  });
});
