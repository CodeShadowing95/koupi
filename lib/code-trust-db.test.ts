import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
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
  const inserted = await database.insert(schema.codes).values(['IA', 'AUTO', 'MIXTE', 'SIGNALE', 'ANCIEN', 'NU', 'DECARTE', 'DEUX', 'VERIFIE', 'APRES', 'REFUSE', 'SANSEXTRAIT', 'REJETE'].map(code => ({ ...make(code, ['SIGNALE', 'ANCIEN', 'DECARTE', 'DEUX', 'APRES'].includes(code) ? { status: 'to_test' as const } : {}), toolId: tool.id }))).returning();
  ids = Object.fromEntries(inserted.map(row => [row.code!, row.id]));

  await database.insert(schema.verificationChecks).values([
    { codeId: ids.IA, score: 80, model: 'claude-haiku', extracted: { codes: [{ code: 'IA' }], calls: [{ model: 'claude-haiku', refused: false }] }, costUsdMicros: 4200, evidence: 'EXTRAIT SECRET', createdAt: daysAgo(3) },
    // L'IA a été appelée mais a refusé, ou n'a rien rendu : on ne dit pas « avec l'aide de l'IA ».
    { codeId: ids.REFUSE, score: 50, model: 'claude-haiku', extracted: { codes: [], calls: [{ model: 'claude-haiku', refused: true }] }, createdAt: daysAgo(2) },
    { codeId: ids.SANSEXTRAIT, score: 50, model: 'claude-haiku', createdAt: daysAgo(2) },
    { codeId: ids.AUTO, score: 60, createdAt: daysAgo(2) },
    // Mixte : une analyse avec IA, puis une plus récente sans IA. La dernière compte.
    { codeId: ids.MIXTE, score: 80, model: 'claude-haiku', extracted: { codes: [], calls: [{ refused: false }] }, createdAt: daysAgo(20) },
    { codeId: ids.MIXTE, score: 70, createdAt: daysAgo(5) },
  ]);
  await database.insert(schema.codeLogs).values([
    { codeId: ids.IA, action: 'verify', previousStatus: 'pending', nextStatus: 'verified', note: 'NOTE PRIVEE DE L’ADMIN', createdAt: daysAgo(6) },
    // Rejeté puis remis « vérifié » par l'édition de la fiche : lastTestedAt porte la date du rejet, le journal n'a aucune action « verify ».
    { codeId: ids.REJETE, action: 'reject', previousStatus: 'verified', nextStatus: 'rejected', note: 'NOTE PRIVEE REJET', createdAt: daysAgo(7) },
    { codeId: ids.SIGNALE, action: 'to_test', previousStatus: 'verified', nextStatus: 'to_test', note: 'Signalé par 3 adresses différentes en 14 jours' },
  ]);
  const reports = (code: string, count: number, daysOld: number, status: 'new' | 'dismissed' | 'accepted' = 'new') =>
    Array.from({ length: count }, (_, index) => ({ codeId: ids[code], reason: 'expired' as const, note: index === 0 ? 'TEXTE LIBRE DU VISITEUR' : null, ipHash: `HASH-SECRET-${code}-${index}`, status, createdAt: daysAgo(daysOld + index * 0.1) }));
  await database.update(schema.codes).set({ lastTestedAt: daysAgo(10) }).where(eq(schema.codes.id, ids.APRES));
  await database.update(schema.codes).set({ lastTestedAt: daysAgo(7) }).where(eq(schema.codes.id, ids.REJETE));
  await database.insert(schema.codeReports).values([
    ...reports('SIGNALE', 3, 1), ...reports('DEUX', 2, 1), ...reports('VERIFIE', 3, 1), ...reports('ANCIEN', 3, 20),
    ...reports('DECARTE', 3, 1, 'dismissed'), ...reports('APRES', 3, 12),
    // Une même adresse qui signale trois fois ne fait qu'une personne.
    ...Array.from({ length: 3 }, () => ({ codeId: ids.NU, reason: 'other' as const, ipHash: 'MEME-IP', status: 'new' as const, createdAt: daysAgo(1) })),
  ]);
}, 30_000);

describe('faits du volet « Pourquoi on y croit » dans le catalogue', () => {
  it('lit la dernière analyse de chaque code et dit si l’IA a servi', async () => {
    const catalog = await loadCatalog(db, { now: NOW });
    const byCode = (code: string) => catalog.codes.find(item => item.code === code)!;
    expect(byCode('IA').trust).toEqual({ handVerifiedAt: daysAgo(6).toISOString(), sourceCheckedAt: daysAgo(3).toISOString(), sourceCheckedWithAi: true });
    expect(byCode('REFUSE').trust?.sourceCheckedWithAi).toBe(false);
    expect(byCode('SANSEXTRAIT').trust?.sourceCheckedWithAi).toBe(false);
    expect(byCode('AUTO').trust).toEqual({ sourceCheckedAt: daysAgo(2).toISOString(), sourceCheckedWithAi: false });
    expect(byCode('MIXTE').trust).toEqual({ sourceCheckedAt: daysAgo(5).toISOString(), sourceCheckedWithAi: false });
  });

  it('la date « à la main » vient de l’action « verify » du journal, pas de lastTestedAt (rejeté puis remis vérifié : aucune date)', async () => {
    const catalog = await loadCatalog(db, { now: NOW });
    const rejete = catalog.codes.find(item => item.code === 'REJETE')!;
    expect(rejete.lastTestedAt).not.toBeNull();
    expect(rejete.trust?.handVerifiedAt).toBeUndefined();
    expect(trustRows(rejete).map(row => row.key)).not.toContain('tested');
  });

  it('ne montre un signalement que si la règle de B1 a joué : code à tester, 3 adresses différentes en 14 jours, après le dernier test', async () => {
    const catalog = await loadCatalog(db, { now: NOW });
    const byCode = (code: string) => catalog.codes.find(item => item.code === code)!;
    expect(byCode('SIGNALE').trust).toEqual({ reportedAt: daysAgo(1).toISOString() });
    for (const quiet of ['DEUX', 'VERIFIE', 'ANCIEN', 'DECARTE', 'APRES', 'NU']) expect(byCode(quiet).trust?.reportedAt, quiet).toBeUndefined();
  });

  it('ne laisse fuir ni note du journal, ni extrait, ni IP hachée, ni coût, ni modèle', async () => {
    const catalog = await loadCatalog(db, { now: NOW });
    const everything = JSON.stringify(catalog) + JSON.stringify(catalog.codes.map(code => trustRows(code)));
    for (const secret of ['NOTE PRIVEE', 'EXTRAIT SECRET', 'HASH-SECRET', 'MEME-IP', 'TEXTE LIBRE', 'Signalé par 3 adresses', 'claude-haiku', '4200', 'costUsd']) expect(everything).not.toContain(secret);
  });

  it('ajoute UNE seule requête groupée, quel que soit le nombre de codes', async () => {
    queries = [];
    await loadCatalog(db, { now: NOW });
    const mine = queries.filter(sql => /verification_checks|code_reports/.test(sql));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatch(/group by/i);
  });

  it('ne lit rien de plus pour l’admin, qui n’affiche pas le volet', async () => {
    queries = [];
    const catalog = await loadCatalog(db, { includeArchived: true, now: NOW });
    expect(queries.filter(sql => /verification_checks|code_reports/.test(sql))).toHaveLength(0);
    expect(catalog.codes.every(code => code.trust === undefined)).toBe(true);
  });
});
