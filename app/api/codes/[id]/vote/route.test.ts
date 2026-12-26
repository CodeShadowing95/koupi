import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import type { Db } from '@/db';
import { createCode } from '@/lib/codes-admin';

const holder: { db?: Db; id?: string } = {};
vi.mock('@/db', () => ({ getDb: () => holder.db }));
vi.mock('@/lib/catalog-server', () => ({ revalidateCatalog: vi.fn() }));

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: 'db/migrations' });
  await db.insert(schema.categories).values({ slug: 'vpn', name: 'VPN' });
  await db.insert(schema.tools).values({ slug: 'nordvpn', name: 'NordVPN', categorySlug: 'vpn', website: 'https://nordvpn.com' });
  const created = await createCode(db, { toolSlug: 'nordvpn', creatorName: 'Ana', discount: '-10 %', sourceUrl: 'https://tiktok.com/@ana/video/1', sourceTitle: '', creatorLink: null, note: null, code: 'LIVE', status: 'verified' });
  if (!created.ok) throw new Error('setup');
  holder.db = db;
  holder.id = created.data.id;
  process.env.HASH_SALT = 'test-salt';
}, 30_000);

const vote = async (worked: boolean, ip: string) => {
  const { POST } = await import('./route');
  return POST(new Request(`http://localhost/api/codes/${holder.id}/vote`, {
    method: 'POST', body: JSON.stringify({ worked }), headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
  }), { params: Promise.resolve({ id: holder.id! }) });
};

describe('POST /api/codes/[id]/vote', () => {
  it('enregistre le vote et le compteur du jour, sans renvoyer de total', async () => {
    const response = await vote(true, '198.51.100.1');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    await vote(false, '198.51.100.2');
    const rows = await holder.db!.select().from(schema.dailyCounters);
    expect(rows.map(row => [row.metric, row.key, row.count]).sort()).toEqual([['vote_down', holder.id, 1], ['vote_up', holder.id, 1]].sort());
    const [code] = await holder.db!.select().from(schema.codes);
    expect([code.votesUp, code.votesDown]).toEqual([1, 1]);
  });

  it('un second vote du même visiteur sur le même code est refusé et ne compte pas', async () => {
    expect((await vote(true, '198.51.100.1')).status).toBe(409);
    const rows = await holder.db!.select().from(schema.dailyCounters);
    expect(rows.find(row => row.metric === 'vote_up')?.count).toBe(1);
  });
});

const voteAs = async (rawId: string, ip: string) => {
  const { POST } = await import('./route');
  return POST(new Request(`http://localhost/api/codes/${rawId}/vote`, {
    method: 'POST', body: JSON.stringify({ worked: true }), headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
  }), { params: Promise.resolve({ id: rawId }) });
};

describe('POST /api/codes/[id]/vote (UUID canonique)', () => {
  it('le même UUID en majuscules reçoit un 409 au second vote, et les compteurs gardent la clé minuscule', async () => {
    const upper = holder.id!.toUpperCase();
    expect((await voteAs(upper, '198.51.100.50')).status).toBe(200);
    expect((await voteAs(holder.id!, '198.51.100.50')).status).toBe(409);
    expect((await voteAs(upper, '198.51.100.50')).status).toBe(409);
    const rows = await holder.db!.select().from(schema.dailyCounters);
    expect(rows.every(row => row.key === holder.id)).toBe(true);
  });
  it('refuse un identifiant qui n’est pas un UUID', async () => {
    expect((await voteAs('pas-un-uuid', '198.51.100.51')).status).toBe(400);
  });
});
