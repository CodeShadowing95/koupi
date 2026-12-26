import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import { loadCatalog } from './catalog-db';
import { trustRows } from './code-trust';

const NOW = new Date('2026-12-26T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

let db: Db;
let ids: Record<string, string>;
let queries: string[];

// Un compteur de requêtes SQL : « une seule requête groupée pour N codes » se vérifie en comptant les allers-retours.
async function freshDb() {
  const client = new PGlite();
  const original = client.query.bind(client);
  (client as unknown as { query: unknown }).query = (sql: string, ...rest: unknown[]) => { queries.push(sql); return (original as (...args: unknown[]) => unknown)(sql, ...rest); };
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: 'db/migrations' });
  return database as unknown as Db;
}

beforeEach(async () => {
  queries = [];
  db = await freshDb();
  const database = db as unknown as ReturnType<typeof drizzle<typeof schema>>;
  await database.insert(schema.categories).values([{ slug: 'vpn', name: 'VPN' }]);
  await database.insert(schema.tools).values([{ slug: 'nordvpn', name: 'NordVPN', categorySlug: 'vpn', website: 'https://nordvpn.com' }]);
  const [creator] = await database.insert(schema.creators).values({ slug: 'ana', name: 'Ana' }).returning();
  const make = (code: string, extra: Partial<typeof schema.codes.$inferInsert> = {}) => ({
    toolId: undefined as unknown as string, code, discount: '-20 %', creatorId: creator.id, sourceUrl: 'https://youtube.com/watch?v=a', sourceTitle: 'Vidéo', status: 'verified' as const, ...extra,
  });
  const [tool] = await database.select().from(schema.tools);
  const inserted = await database.insert(schema.codes).values(['IA', 'AUTO', 'MIXTE', 'SIGNALE', 'ANCIEN', 'NU', 'DECARTE'].map(code => ({ ...make(code), toolId: tool.id }))).returning();
  ids = Object.fromEntries(inserted.map(row => [row.code!, row.id]));

  await database.insert(schema.verificationChecks).values([
    { codeId: ids.IA, score: 80, model: 'claude-haiku', costUsdMicros: 4200, evidence: 'EXTRAIT SECRET', createdAt: daysAgo(3) },
    { codeId: ids.AUTO, score: 60, createdAt: daysAgo(2) },
    // Mixte : une analyse avec IA, puis une plus récente sans IA. La dernière compte.
    { codeId: ids.MIXTE, score: 80, model: 'claude-haiku', createdAt: daysAgo(20) },
    { codeId: ids.MIXTE, score: 70, createdAt: daysAgo(5) },
  ]);
  await database.insert(schema.codeLogs).values([
    { codeId: ids.IA, action: 'verify', previousStatus: 'pending', nextStatus: 'verified', note: 'NOTE PRIVEE DE L’ADMIN' },
    { codeId: ids.SIGNALE, action: 'to_test', previousStatus: 'verified', nextStatus: 'to_test', note: 'Signalé par 3 adresses différentes en 14 jours' },
  ]);
  await database.insert(schema.codeReports).values([
    { codeId: ids.SIGNALE, reason: 'expired', note: 'TEXTE LIBRE DU VISITEUR', ipHash: 'HASH-SECRET-1', status: 'new', createdAt: daysAgo(4) },
    { codeId: ids.SIGNALE, reason: 'other', ipHash: 'HASH-SECRET-2', status: 'new', createdAt: daysAgo(1) },
    { codeId: ids.ANCIEN, reason: 'expired', ipHash: 'HASH-SECRET-3', status: 'new', createdAt: daysAgo(45) },
    { codeId: ids.DECARTE, reason: 'expired', ipHash: 'HASH-SECRET-4', status: 'dismissed', createdAt: daysAgo(2) },
  ]);
}, 30_000);

describe('faits du volet « Pourquoi on y croit » dans le catalogue', () => {
  it('lit la dernière analyse de chaque code et dit si l’IA a servi', async () => {
    const catalog = await loadCatalog(db, { now: NOW });
    const byCode = (code: string) => catalog.codes.find(item => item.code === code)!;
    expect(byCode('IA').trust).toEqual({ sourceCheckedAt: daysAgo(3).toISOString(), sourceCheckedWithAi: true });
    expect(byCode('AUTO').trust).toEqual({ sourceCheckedAt: daysAgo(2).toISOString(), sourceCheckedWithAi: false });
    expect(byCode('MIXTE').trust).toEqual({ sourceCheckedAt: daysAgo(5).toISOString(), sourceCheckedWithAi: false });
  });

  it('ne garde que les signalements encore à traiter des 30 derniers jours, par leur date la plus récente', async () => {
    const catalog = await loadCatalog(db, { now: NOW });
    const byCode = (code: string) => catalog.codes.find(item => item.code === code)!;
    expect(byCode('SIGNALE').trust).toEqual({ reportedAt: daysAgo(1).toISOString() });
    expect(byCode('ANCIEN').trust).toBeUndefined();
    expect(byCode('DECARTE').trust).toBeUndefined();
    expect(byCode('NU').trust).toBeUndefined();
  });

  it('ne laisse fuir ni note du journal, ni extrait, ni IP hachée, ni coût, ni modèle', async () => {
    const catalog = await loadCatalog(db, { now: NOW });
    const everything = JSON.stringify(catalog) + JSON.stringify(catalog.codes.map(code => trustRows(code)));
    for (const secret of ['NOTE PRIVEE', 'EXTRAIT SECRET', 'HASH-SECRET', 'TEXTE LIBRE', 'Signalé par 3 adresses', 'claude-haiku', '4200', 'costUsd']) expect(everything).not.toContain(secret);
  });

  it('ajoute deux requêtes groupées, quel que soit le nombre de codes', async () => {
    queries = [];
    await loadCatalog(db, { now: NOW });
    const mine = queries.filter(sql => /verification_checks|code_reports/.test(sql));
    expect(mine).toHaveLength(2);
    expect(mine.every(sql => /group by/i.test(sql))).toBe(true);
  });

  it('ne lit rien de plus pour l’admin, qui n’affiche pas le volet', async () => {
    queries = [];
    const catalog = await loadCatalog(db, { includeArchived: true, now: NOW });
    expect(queries.filter(sql => /verification_checks|code_reports/.test(sql))).toHaveLength(0);
    expect(catalog.codes.every(code => code.trust === undefined)).toBe(true);
  });
});
