import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import { kitUnlocked } from './season-kit-server';

describe('kit réservé aux pages revendiquées', () => {
  let db: Db;
  beforeAll(async () => {
    db = drizzle(new PGlite(), { schema }) as unknown as Db;
    await migrate(db as never, { migrationsFolder: 'db/migrations' });
    const [claimed, pending, provisional] = await db.insert(schema.creators).values([
      { slug: 'revendiquee', name: 'Revendiquée' }, { slug: 'en-cours', name: 'En cours' }, { slug: 'provisoire', name: 'Provisoire' },
    ]).returning();
    await db.insert(schema.creatorAccounts).values([
      { creatorId: claimed.id, platform: 'youtube', handle: '@a', url: 'https://youtube.com/@a', claimStatus: 'verified' },
      { creatorId: pending.id, platform: 'youtube', handle: '@b', url: 'https://youtube.com/@b', claimStatus: 'pending' },
      { creatorId: provisional.id, platform: 'instagram', handle: '@c', url: 'https://instagram.com/c' },
    ]);
  });
  it('ouvre le kit à une page revendiquée', async () => { expect(await kitUnlocked(db, 'revendiquee')).toBe(true); });
  it('le refuse à une page non revendiquée, provisoire ou inconnue', async () => {
    expect(await kitUnlocked(db, 'en-cours')).toBe(false);
    expect(await kitUnlocked(db, 'provisoire')).toBe(false);
    expect(await kitUnlocked(db, 'inconnue')).toBe(false);
  });
});
