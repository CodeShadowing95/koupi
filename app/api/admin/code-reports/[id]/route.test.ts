import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import { createCode } from '@/lib/codes-admin';

const holder: { db?: unknown } = {};
const revalidateCatalog = vi.fn();
vi.mock('@/db', () => ({ getDb: () => holder.db }));
vi.mock('@/lib/catalog-server', () => ({ revalidateCatalog: () => revalidateCatalog() }));
vi.mock('@/lib/admin-guard', async importOriginal => ({ ...(await importOriginal<typeof import('@/lib/admin-guard')>()), isAdminRequest: async () => true }));

let reportId = '';

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: 'db/migrations' });
  holder.db = db;
  await db.insert(schema.categories).values({ slug: 'vpn', name: 'VPN' });
  await db.insert(schema.tools).values({ slug: 'nordvpn', name: 'NordVPN', categorySlug: 'vpn', website: 'https://nordvpn.com' });
  const created = await createCode(db as unknown as Db, { toolSlug: 'nordvpn', creatorName: 'Ana', code: 'ANA10', discount: '-10 %', sourceUrl: 'https://youtube.com/watch?v=a', sourceTitle: '', creatorLink: null, note: null, status: 'to_test' });
  if (!created.ok) throw new Error(created.error);
  const [report] = await db.insert(schema.codeReports).values({ codeId: created.data.id, reason: 'expired', ipHash: 'h' }).returning();
  reportId = report.id;
}, 30_000);

const patch = async (body: unknown) => {
  const { PATCH } = await import('./route');
  return PATCH(new Request(`http://localhost/api/admin/code-reports/${reportId}`, { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) as never, { params: Promise.resolve({ id: reportId }) });
};

describe('PATCH /api/admin/code-reports/[id]', () => {
  it('vide le cache du catalogue pour chaque action (la ligne « Signalement » du volet public en dépend)', async () => {
    for (const action of ['dismiss', 'reopen', 'accept', 'reopen']) {
      revalidateCatalog.mockClear();
      const response = await patch({ action });
      expect(response.status, action).toBe(200);
      expect(revalidateCatalog, action).toHaveBeenCalledTimes(1);
    }
  });

  it('ne vide rien quand la requête est refusée', async () => {
    revalidateCatalog.mockClear();
    expect((await patch({ action: 'nope' })).status).toBe(400);
    expect(revalidateCatalog).not.toHaveBeenCalled();
  });
});
