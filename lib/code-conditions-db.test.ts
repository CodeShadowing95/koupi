import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import { loadCatalog } from './catalog-db';
import { createCode, parseCodeInput, updateCode, type CodeInput } from './codes-admin';
import { loadConditionSuggestions } from './condition-suggestions';
import { EMPTY_CONDITIONS } from './code-conditions';

async function freshDb() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: 'db/migrations' });
  await db.insert(schema.categories).values([{ slug: 'vpn', name: 'VPN' }]);
  await db.insert(schema.tools).values([{ slug: 'nordvpn', name: 'NordVPN', categorySlug: 'vpn', website: 'https://nordvpn.com' }]);
  return db as unknown as Db;
}

const base: CodeInput = { toolSlug: 'nordvpn', creatorName: 'Ana', code: 'MERCI20', discount: '-20 %', sourceUrl: 'https://youtube.com/watch?v=a', sourceTitle: 'Vidéo', creatorLink: null, status: 'to_test', note: null };
const full = { newCustomersOnly: true, minPurchase: '30 €', countries: ['FR', 'BE'], discountKind: 'percent' as const };

let db: Db;
beforeEach(async () => { db = await freshDb(); }, 30_000);

const row = async (id: string) => (await db.select().from(schema.codes).where(eq(schema.codes.id, id)))[0];
const logs = async (id: string) => db.select().from(schema.codeLogs).where(eq(schema.codeLogs.codeId, id));

describe('validation côté serveur', () => {
  it('ne touche pas aux conditions quand le formulaire n’en parle pas, et valide quand il en parle', () => {
    const body = { toolSlug: 'nordvpn', code: 'X', discount: '-10 %' };
    expect(parseCodeInput(body)).toMatchObject({ ok: true });
    expect('conditions' in (parseCodeInput(body) as { data: object }).data).toBe(false);
    expect(parseCodeInput({ ...body, conditions: { newCustomersOnly: null } })).toMatchObject({ ok: true, data: { conditions: EMPTY_CONDITIONS } });
    expect(parseCodeInput({ ...body, conditions: { countries: ['FRA'] } })).toMatchObject({ ok: false });
    expect(parseCodeInput({ ...body, conditions: { discountKind: 'gratuit' } })).toMatchObject({ ok: false });
  });
});

describe('écriture des conditions', () => {
  it('crée un code sans conditions : tout reste nul, jamais « non »', async () => {
    const created = await createCode(db, base);
    if (!created.ok) throw new Error(created.error);
    expect(await row(created.data.id)).toMatchObject({ newCustomersOnly: null, minPurchase: null, countries: null, discountKind: null });
    const catalog = await loadCatalog(db);
    expect(catalog.codes[0].conditions).toBeUndefined();
  });

  it('écrit les quatre champs, les relit dans le catalogue et les note dans code_logs', async () => {
    const created = await createCode(db, { ...base, conditions: full });
    if (!created.ok) throw new Error(created.error);
    expect(await row(created.data.id)).toMatchObject({ newCustomersOnly: true, minPurchase: '30 €', countries: ['FR', 'BE'], discountKind: 'percent' });
    expect((await loadCatalog(db)).codes[0].conditions).toEqual(full);
    expect((await logs(created.data.id))[0].note).toContain('nouveaux clients inconnu → oui');
  });

  it('distingue « non » de « inconnu » et peut revenir à « inconnu »', async () => {
    const created = await createCode(db, { ...base, conditions: { ...EMPTY_CONDITIONS, newCustomersOnly: false } });
    if (!created.ok) throw new Error(created.error);
    expect((await row(created.data.id)).newCustomersOnly).toBe(false);
    expect((await loadCatalog(db)).codes[0].conditions).toEqual({ ...EMPTY_CONDITIONS, newCustomersOnly: false });
    await updateCode(db, created.data.id, { ...base, conditions: EMPTY_CONDITIONS });
    expect((await row(created.data.id)).newCustomersOnly).toBeNull();
    expect((await logs(created.data.id)).at(-1)?.note).toBe('Conditions : nouveaux clients non → inconnu.');
  });

  it('une modification sans conditions dans le formulaire garde celles qui existent, sans note', async () => {
    const created = await createCode(db, { ...base, conditions: full });
    if (!created.ok) throw new Error(created.error);
    await updateCode(db, created.data.id, { ...base, discount: '-25 %' });
    expect(await row(created.data.id)).toMatchObject({ discount: '-25 %', newCustomersOnly: true, minPurchase: '30 €' });
    expect((await logs(created.data.id)).at(-1)?.note).toBeNull();
  });
});

describe('suggestions de la vérification IA', () => {
  it('lit la dernière extraction sans jamais écrire dans le code', async () => {
    const created = await createCode(db, base);
    if (!created.ok) throw new Error(created.error);
    await db.insert(schema.verificationChecks).values([
      { codeId: created.data.id, score: 50, extracted: { codes: [{ code: 'MERCI20', conditions: 'ancienne lecture' }] }, createdAt: new Date('2026-01-01') },
      { codeId: created.data.id, score: 60, extracted: { codes: [{ code: 'MERCI20', conditions: 'Nouveaux clients seulement' }] }, createdAt: new Date('2026-02-01') },
    ]);
    const before = await row(created.data.id);
    const suggestions = await loadConditionSuggestions(db, [{ id: created.data.id, code: 'MERCI20' }]);
    expect(suggestions).toEqual({ [created.data.id]: { values: {}, text: 'Nouveaux clients seulement' } });
    expect(await row(created.data.id)).toEqual(before);
    expect(await logs(created.data.id)).toHaveLength(1);
  });

  it('ne propose rien sans extraction', async () => {
    const created = await createCode(db, base);
    if (!created.ok) throw new Error(created.error);
    await db.insert(schema.verificationChecks).values({ codeId: created.data.id, score: 40 });
    expect(await loadConditionSuggestions(db, [{ id: created.data.id, code: 'MERCI20' }])).toEqual({});
  });
});
