import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import { createCode, type CodeInput } from './codes-admin';
import type { ReportReason } from './code-reports';
import { countNewReports, handleCodeReport, listCodeReports, recordCodeReport } from './code-reports-db';

let db: Db;
const base: CodeInput = {
  toolSlug: 'nordvpn', creatorName: 'Ana', code: 'ANA10', discount: '-10 %', sourceUrl: 'https://youtube.com/watch?v=a',
  sourceTitle: '', creatorLink: null, note: null, status: 'verified',
};
const day = 24 * 60 * 60 * 1000;
// Après la création des codes (un code vérifié a une date de test) : les signalements viennent toujours après.
const t0 = new Date(Date.now() + 60 * 60 * 1000);

beforeAll(async () => {
  db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: 'db/migrations' });
  await db.insert(schema.categories).values({ slug: 'vpn', name: 'VPN' });
  await db.insert(schema.tools).values({ slug: 'nordvpn', name: 'NordVPN', categorySlug: 'vpn', website: 'https://nordvpn.com' });
});

async function newCode(code: string, status: CodeInput['status'] = 'verified') {
  const created = await createCode(db, { ...base, code, status });
  if (!created.ok) throw new Error(created.error);
  return created.data.id;
}
const report = (codeId: string, ipHash: string, now: Date, reason: ReportReason = 'expired', note: string | null = null) =>
  recordCodeReport(db, { codeId, reason, note }, ipHash, now);
const statusOf = async (id: string) => (await db.select().from(schema.codes).where(eq(schema.codes.id, id)))[0].status;

describe('recordCodeReport', () => {
  it('un seul signalement est gardé sans rien changer au code', async () => {
    const id = await newCode('ONE');
    expect(await report(id, 'ip-a', t0)).toEqual({ ok: true, flagged: false });
    expect(await statusOf(id)).toBe('verified');
    expect(await db.select().from(schema.codeReports).where(eq(schema.codeReports.codeId, id))).toHaveLength(1);
  });

  it('refuse un second signalement de la même IP sur le même code dans les 24 h, pas sur un autre code ni le lendemain', async () => {
    const id = await newCode('DUP');
    const other = await newCode('DUP2');
    expect(await report(id, 'ip-a', t0)).toMatchObject({ ok: true });
    expect(await report(id, 'ip-a', new Date(t0.getTime() + day - 1))).toEqual({ ok: false, error: 'duplicate' });
    expect(await report(other, 'ip-a', t0)).toMatchObject({ ok: true });
    expect(await report(id, 'ip-a', new Date(t0.getTime() + day))).toMatchObject({ ok: true });
  });

  it('lit un uuid en majuscules comme le même code : second signalement refusé', async () => {
    const id = await newCode('UPPER');
    expect(await report(id, 'ip-a', t0)).toMatchObject({ ok: true });
    expect(await report(id.toUpperCase(), 'ip-a', new Date(t0.getTime() + 60_000))).toEqual({ ok: false, error: 'duplicate' });
  });

  it('limite de 24 h : à 23 h 59 refusé, à 24 h 01 accepté', async () => {
    const id = await newCode('EDGE');
    await report(id, 'ip-a', t0);
    expect(await report(id, 'ip-a', new Date(t0.getTime() + day - 60_000))).toEqual({ ok: false, error: 'duplicate' });
    expect(await report(id, 'ip-a', new Date(t0.getTime() + day + 60_000))).toMatchObject({ ok: true });
  });

  it('deux envois simultanés de la même IP : un seul est gardé', async () => {
    const id = await newCode('RACE');
    const results = await Promise.all([report(id, 'ip-a', t0), report(id, 'ip-a', t0), report(id, 'ip-a', t0)]);
    expect(results.filter(result => result.ok)).toHaveLength(1);
    expect(await db.select().from(schema.codeReports).where(eq(schema.codeReports.codeId, id))).toHaveLength(1);
  });

  it('répond « introuvable » pour un code inconnu, caché ou archivé', async () => {
    expect(await report('7f9c24e8-3b1a-4c55-9a77-0d2f6b1e8a10', 'ip-a', t0)).toEqual({ ok: false, error: 'not_found' });
    const hidden = await newCode('HIDDEN', 'pending');
    expect(await report(hidden, 'ip-a', t0)).toEqual({ ok: false, error: 'not_found' });
    const archived = await newCode('ARCH');
    await db.update(schema.codes).set({ archivedAt: t0 }).where(eq(schema.codes.id, archived));
    expect(await report(archived, 'ip-a', t0)).toEqual({ ok: false, error: 'not_found' });
  });

  it('3 personnes différentes passent le code à tester, avec une ligne de journal qui explique pourquoi', async () => {
    const id = await newCode('THREE');
    expect(await report(id, 'ip-a', t0)).toMatchObject({ flagged: false });
    expect(await report(id, 'ip-b', new Date(t0.getTime() + day))).toMatchObject({ flagged: false });
    expect(await statusOf(id)).toBe('verified');
    expect(await report(id, 'ip-c', new Date(t0.getTime() + 2 * day))).toEqual({ ok: true, flagged: true });
    expect(await statusOf(id)).toBe('to_test');
    const logs = await db.select().from(schema.codeLogs).where(eq(schema.codeLogs.codeId, id));
    const flag = logs.find(log => log.action === 'to_test');
    expect(flag).toMatchObject({ previousStatus: 'verified', nextStatus: 'to_test' });
    expect(flag?.note).toMatch(/3 adresses différentes/);
    expect(flag?.note).toMatch(/plusieurs adresses/);
    // Un quatrième signalement ne refait pas de ligne : le code est déjà à tester.
    expect(await report(id, 'ip-d', new Date(t0.getTime() + 3 * day))).toMatchObject({ flagged: false });
    expect((await db.select().from(schema.codeLogs).where(eq(schema.codeLogs.codeId, id))).filter(log => log.action === 'to_test')).toHaveLength(1);
  });

  it('ne compte pas des signalements espacés de plus de 14 jours', async () => {
    const id = await newCode('SLOW');
    await report(id, 'ip-a', t0);
    await report(id, 'ip-b', new Date(t0.getTime() + 8 * day));
    expect(await report(id, 'ip-c', new Date(t0.getTime() + 15 * day))).toMatchObject({ flagged: false });
    expect(await statusOf(id)).toBe('verified');
  });

  it('ne compte pas les signalements d’avant le dernier test de l’admin', async () => {
    const id = await newCode('TESTED');
    for (const ip of ['a', 'b', 'c']) await report(id, `ip-${ip}`, t0);
    expect(await statusOf(id)).toBe('to_test');
    // L'admin teste le code et le revérifie.
    await db.update(schema.codes).set({ status: 'verified', lastTestedAt: new Date(t0.getTime() + day) }).where(eq(schema.codes.id, id));
    expect(await report(id, 'ip-d', new Date(t0.getTime() + 2 * day))).toMatchObject({ ok: true, flagged: false });
    expect(await statusOf(id)).toBe('verified');
    // Il faut de nouveau 3 personnes depuis ce test.
    await report(id, 'ip-e', new Date(t0.getTime() + 3 * day));
    expect(await report(id, 'ip-f', new Date(t0.getTime() + 4 * day))).toMatchObject({ flagged: true });
  });

  it('ne compte pas un signalement déjà accepté', async () => {
    const id = await newCode('ACCEPTED');
    await report(id, 'ip-a', t0);
    await report(id, 'ip-b', t0);
    const [first] = await db.select().from(schema.codeReports).where(eq(schema.codeReports.codeId, id));
    await handleCodeReport(db, first.id, { action: 'accept' });
    expect(await report(id, 'ip-c', new Date(t0.getTime() + day))).toMatchObject({ flagged: false });
  });

  it('ne compte pas un signalement écarté par l’admin', async () => {
    const id = await newCode('DISMISSED');
    await report(id, 'ip-a', t0);
    await report(id, 'ip-b', t0);
    const [first] = await db.select().from(schema.codeReports).where(eq(schema.codeReports.codeId, id));
    await handleCodeReport(db, first.id, { action: 'dismiss' });
    expect(await report(id, 'ip-c', new Date(t0.getTime() + day))).toMatchObject({ flagged: false });
    expect(await statusOf(id)).toBe('verified');
  });

  it('ne change pas un code déjà à tester', async () => {
    const id = await newCode('TOTEST', 'to_test');
    for (const [i, ip] of ['a', 'b', 'c'].entries()) await report(id, `ip-${ip}`, new Date(t0.getTime() + i * 60_000));
    expect(await statusOf(id)).toBe('to_test');
    expect((await db.select().from(schema.codeLogs).where(eq(schema.codeLogs.codeId, id))).filter(log => log.action === 'to_test')).toHaveLength(0);
  });
});

describe('file de l’admin', () => {
  it('liste le motif, la note, le code, l’outil et le créateur, jamais l’IP hachée', async () => {
    const id = await newCode('LIST');
    await report(id, 'secret-ip-hash-123', t0, 'other', 'Refusé au paiement');
    const items = await listCodeReports(db);
    const item = items.find(entry => entry.codeId === id)!;
    expect(item).toMatchObject({ reason: 'other', reasonLabel: 'Autre problème', note: 'Refusé au paiement', code: 'LIST', toolName: 'NordVPN', creatorName: 'Ana', status: 'new', openOnCode: 1 });
    expect(JSON.stringify(items)).not.toContain('secret-ip-hash-123');
    expect(Object.keys(item)).not.toContain('ipHash');
    expect(await countNewReports(db)).toBeGreaterThan(0);
  });

  it('écarter un signalement le sort de la file sans toucher au code', async () => {
    const id = await newCode('DISMISS');
    await report(id, 'ip-a', t0);
    const [row] = await db.select().from(schema.codeReports).where(eq(schema.codeReports.codeId, id));
    expect(await handleCodeReport(db, row.id, { action: 'dismiss' })).toEqual({ ok: true, data: { status: 'dismissed', archived: false } });
    const after = (await db.select().from(schema.codeReports).where(eq(schema.codeReports.id, row.id)))[0];
    expect(after.status).toBe('dismissed');
    expect(after.handledAt).not.toBeNull();
    expect(await statusOf(id)).toBe('verified');
    expect(await handleCodeReport(db, row.id, { action: 'reopen' })).toMatchObject({ ok: true });
    expect((await db.select().from(schema.codeReports).where(eq(schema.codeReports.id, row.id)))[0]).toMatchObject({ status: 'new', handledAt: null });
  });

  it('accepter sans archiver ne touche pas au code ; accepter en archivant archive le code et ferme ses signalements', async () => {
    const keep = await newCode('KEEP');
    await report(keep, 'ip-a', t0);
    const [keepRow] = await db.select().from(schema.codeReports).where(eq(schema.codeReports.codeId, keep));
    expect(await handleCodeReport(db, keepRow.id, { action: 'accept' })).toEqual({ ok: true, data: { status: 'accepted', archived: false } });
    expect((await db.select().from(schema.codes).where(eq(schema.codes.id, keep)))[0].archivedAt).toBeNull();

    const gone = await newCode('GONE');
    await report(gone, 'ip-a', t0);
    await report(gone, 'ip-b', t0, 'broken_link');
    const rows = await db.select().from(schema.codeReports).where(eq(schema.codeReports.codeId, gone));
    expect(await handleCodeReport(db, rows[0].id, { action: 'accept', archive: true })).toEqual({ ok: true, data: { status: 'accepted', archived: true } });
    expect((await db.select().from(schema.codes).where(eq(schema.codes.id, gone)))[0].archivedAt).not.toBeNull();
    expect((await db.select().from(schema.codeReports).where(eq(schema.codeReports.codeId, gone))).map(row => row.status)).toEqual(['accepted', 'accepted']);
    const log = (await db.select().from(schema.codeLogs).where(eq(schema.codeLogs.codeId, gone))).find(entry => entry.action === 'archive');
    expect(log?.note).toMatch(/signalement/);
  });

  it('refuse une action inconnue et un signalement inexistant', async () => {
    expect(await handleCodeReport(db, '7f9c24e8-3b1a-4c55-9a77-0d2f6b1e8a10', { action: 'dismiss' })).toEqual({ ok: false, error: 'Signalement introuvable.' });
    expect(await handleCodeReport(db, '7f9c24e8-3b1a-4c55-9a77-0d2f6b1e8a10', { action: 'nope' })).toEqual({ ok: false, error: 'Action inconnue.' });
  });
});
