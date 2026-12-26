import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import { createCode } from '@/lib/codes-admin';

const holder: { db?: unknown } = {};
vi.mock('@/db', () => ({ getDb: () => holder.db }));
vi.mock('@/lib/catalog-server', () => ({ revalidateCatalog: vi.fn() }));

let codeId = '';
const unknownId = '7f9c24e8-3b1a-4c55-9a77-0d2f6b1e8a10';

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: 'db/migrations' });
  holder.db = db;
  process.env.HASH_SALT = 'test-salt';
  await db.insert(schema.categories).values({ slug: 'vpn', name: 'VPN' });
  await db.insert(schema.tools).values({ slug: 'nordvpn', name: 'NordVPN', categorySlug: 'vpn', website: 'https://nordvpn.com' });
  const created = await createCode(db as unknown as Db, { toolSlug: 'nordvpn', creatorName: 'Ana', code: 'ANA10', discount: '-10 %', sourceUrl: 'https://youtube.com/watch?v=a', sourceTitle: '', creatorLink: null, note: null, status: 'verified' });
  if (!created.ok) throw new Error(created.error);
  codeId = created.data.id;
});

const send = async (id: string, body: unknown, ip: string) => {
  const { POST } = await import('./route');
  return POST(new Request(`http://localhost/api/codes/${id}/report`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
  }), { params: Promise.resolve({ id }) });
};
const reports = () => (holder.db as ReturnType<typeof drizzle>).select().from(schema.codeReports);

describe('POST /api/codes/[id]/report', () => {
  it('enregistre un signalement avec une IP hachée, jamais l’IP en clair', async () => {
    const response = await send(codeId, { reason: 'refused_at_checkout', note: '  Refusé au paiement ' }, '203.0.113.1');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const [row] = await reports();
    expect(row).toMatchObject({ codeId, reason: 'refused_at_checkout', note: 'Refusé au paiement', status: 'new' });
    expect(row.ipHash).toMatch(/^[0-9a-f]{16,}$/);
    expect(row.ipHash).not.toContain('203.0.113.1');
  });

  it('refuse un second signalement du même code depuis la même IP (409), accepte une autre IP', async () => {
    expect((await send(codeId, { reason: 'expired' }, '203.0.113.1')).status).toBe(409);
    expect((await send(codeId, { reason: 'expired' }, '203.0.113.2')).status).toBe(200);
  });

  it('répond 400 pour un motif inconnu, une note trop longue ou un identifiant invalide', async () => {
    expect((await send(codeId, { reason: 'spam' }, '203.0.113.3')).status).toBe(400);
    expect((await send(codeId, {}, '203.0.113.3')).status).toBe(400);
    expect((await send(codeId, { reason: 'other', note: 'a'.repeat(501) }, '203.0.113.3')).status).toBe(400);
    expect((await send('pas-un-uuid', { reason: 'other' }, '203.0.113.3')).status).toBe(400);
    expect(await reports()).toHaveLength(2);
  });

  it('répond 404 pour un code inconnu', async () => {
    expect((await send(unknownId, { reason: 'expired' }, '203.0.113.4')).status).toBe(404);
  });

  it('limite à 10 signalements par IP et par heure (429)', async () => {
    const db = holder.db as ReturnType<typeof drizzle>;
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      const created = await createCode(db as unknown as Db, { toolSlug: 'nordvpn', creatorName: 'Ana', code: `RATE${i}`, discount: '-10 %', sourceUrl: 'https://youtube.com/watch?v=a', sourceTitle: '', creatorLink: null, note: null, status: 'verified' });
      if (!created.ok) throw new Error(created.error);
      ids.push(created.data.id);
    }
    const statuses = [];
    for (const id of ids) statuses.push((await send(id, { reason: 'expired' }, '203.0.113.9')).status);
    expect(statuses).toEqual([...Array(10).fill(200), 429]);
  });

  it('fait passer le code à tester au troisième signalement de personnes différentes', async () => {
    const db = holder.db as ReturnType<typeof drizzle>;
    expect((await send(codeId, { reason: 'broken_link' }, '203.0.113.20')).status).toBe(200);
    const [code] = await db.select().from(schema.codes).where(eq(schema.codes.id, codeId));
    expect(code.status).toBe('to_test');
  });
});

describe('POST /api/codes/[id]/report : adresses équivalentes', () => {
  it('compte une seule personne pour une IPv4 et sa forme mappée, et pour deux adresses d’un même /64', async () => {
    expect((await send(codeId, { reason: 'other' }, '198.51.100.40')).status).toBe(200);
    expect((await send(codeId, { reason: 'other' }, '::ffff:198.51.100.40')).status).toBe(409);
    expect((await send(codeId, { reason: 'other' }, '2001:db8:aa:bb::1')).status).toBe(200);
    expect((await send(codeId, { reason: 'other' }, '2001:db8:aa:bb:1234::9')).status).toBe(409);
  });
});

describe('POST /api/codes/[id]/report avec Turnstile', () => {
  afterEach(() => { delete process.env.TURNSTILE_SECRET_KEY; vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('refuse un signalement sans jeton anti-robot valide', async () => {
    process.env.TURNSTILE_SECRET_KEY = 'secret';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false }))));
    expect((await send(codeId, { reason: 'other', turnstileToken: 'faux' }, '203.0.113.30')).status).toBe(400);
    expect((await send(codeId, { reason: 'other' }, '203.0.113.30')).status).toBe(400);
  });

  it('accepte un signalement quand Cloudflare valide le jeton', async () => {
    process.env.TURNSTILE_SECRET_KEY = 'secret';
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ success: true })));
    vi.stubGlobal('fetch', fetcher);
    expect((await send(codeId, { reason: 'other', turnstileToken: 'bon' }, '203.0.113.31')).status).toBe(200);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('ferme les signalements en production si la clé secrète manque', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect((await send(codeId, { reason: 'other', turnstileToken: 'jeton' }, '203.0.113.32')).status).toBe(503);
  });
});
