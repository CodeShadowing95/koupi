// La migration 0036 (ADR-0052) s'applique sur une base vide comme sur une base qui a déjà des codes,
// et les codes existants gardent des conditions nulles (« inconnu »).
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';

const newDb = () => drizzle(new PGlite(), { schema }) as unknown as Db;
const migrateWith = (db: Db, folder: string) => migrate(db as never, { migrationsFolder: folder });

async function seed(db: Db) {
  await db.execute(sql`insert into categories (slug, name) values ('vpn', 'VPN')`);
  await db.execute(sql`insert into tools (slug, name, category_slug, website) values ('nord', 'Nord', 'vpn', 'https://nord.com')`);
  await db.execute(sql`insert into creators (slug, name) values ('ana', 'Ana')`);
  await db.execute(sql`insert into codes (tool_id, creator_id, code, discount, source_url)
    select t.id, c.id, 'ANA10', '-10 %', 'https://youtu.be/1' from tools t, creators c`);
}

describe('migration 0036 : signalements et conditions des codes', { timeout: 60_000 }, () => {
  it('s’applique sur une base vide', async () => {
    const db = newDb();
    await migrateWith(db, 'db/migrations');
    await expect(db.select().from(schema.codeReports)).resolves.toEqual([]);
  });

  it('s’applique sur une base qui a déjà des codes, qui gardent des conditions nulles', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'merkod-migrations-'));
    // Le migrateur ne lit que le journal et les .sql : inutile de copier les instantanés.
    mkdirSync(join(folder, 'meta'));
    for (const name of readdirSync('db/migrations').filter(file => file.endsWith('.sql'))) copyFileSync(join('db/migrations', name), join(folder, name));
    copyFileSync('db/migrations/meta/_journal.json', join(folder, 'meta', '_journal.json'));
    const journalPath = join(folder, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
    const full = JSON.stringify(journal);
    journal.entries = journal.entries.filter(entry => !entry.tag.startsWith('0036_'));
    expect(journal.entries.length).toBeGreaterThan(30);
    writeFileSync(journalPath, JSON.stringify(journal));

    const db = newDb();
    await migrateWith(db, folder);
    await seed(db);
    writeFileSync(journalPath, full);
    await migrateWith(db, folder);

    const [row] = await db.select().from(schema.codes);
    expect(row.code).toBe('ANA10');
    expect(row.newCustomersOnly).toBeNull();
    expect(row.minPurchase).toBeNull();
    expect(row.countries).toBeNull();
    expect(row.discountKind).toBeNull();
    rmSync(folder, { recursive: true, force: true });
  });

  it('refuse les valeurs hors liste et accepte les nouvelles mesures', async () => {
    const db = newDb();
    await migrateWith(db, 'db/migrations');
    await seed(db);
    const [row] = await db.select().from(schema.codes);
    await expect(db.update(schema.codes).set({ discountKind: 'gratuit' as never })).rejects.toThrow();
    await expect(db.update(schema.codes).set({ minPurchase: 'x'.repeat(41) })).rejects.toThrow();
    await expect(db.execute(sql`update codes set countries = '"FR"'::jsonb`)).rejects.toThrow();
    await db.update(schema.codes).set({ newCustomersOnly: false, minPurchase: '30 €', countries: ['FR', 'BE'], discountKind: 'percent' });
    const [after] = await db.select().from(schema.codes);
    expect(after).toMatchObject({ newCustomersOnly: false, minPurchase: '30 €', countries: ['FR', 'BE'], discountKind: 'percent' });

    await db.insert(schema.dailyCounters).values([{ day: '2026-01-01', metric: 'vote_up', key: row.id, count: 1 }, { day: '2026-01-01', metric: 'vote_down', key: row.id, count: 1 }]);
    await expect(db.execute(sql`insert into daily_counters (day, metric, key) values ('2026-01-01', 'autre', 'k')`)).rejects.toThrow();
  });

  it('enregistre un signalement avec ses valeurs par défaut et refuse un motif inconnu', async () => {
    const db = newDb();
    await migrateWith(db, 'db/migrations');
    await seed(db);
    const [row] = await db.select().from(schema.codes);
    const [report] = await db.insert(schema.codeReports).values({ codeId: row.id, reason: 'expired', ipHash: 'h' }).returning();
    expect(report).toMatchObject({ status: 'new', note: null, handledAt: null });
    await expect(db.insert(schema.codeReports).values({ codeId: row.id, reason: 'spam' as never, ipHash: 'h' })).rejects.toThrow();
    await expect(db.insert(schema.codeReports).values({ codeId: row.id, reason: 'other', note: 'a'.repeat(501), ipHash: 'h' })).rejects.toThrow();
    await expect(db.insert(schema.codeReports).values({ codeId: row.id, reason: 'other', ipHash: null as never })).rejects.toThrow();
  });
});
