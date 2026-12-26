// Retours datés (lot B3) : chaque vote écrit aussi le compteur du jour, le catalogue lit les 30 derniers jours en une requête,
// et le site n'affiche plus ni pourcentage ni total de votes.
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import { audienceStats, bumpCounter, recordVote } from './audience';
import { loadCatalog } from './catalog-db';
import { createCode } from './codes-admin';
import { feedbackSentence } from './recent-feedback';

async function setup() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: 'db/migrations' });
  await db.insert(schema.categories).values({ slug: 'vpn', name: 'VPN' });
  await db.insert(schema.tools).values({ slug: 'nordvpn', name: 'NordVPN', categorySlug: 'vpn', website: 'https://nordvpn.com' });
  const input = { toolSlug: 'nordvpn', creatorName: 'Ana', discount: '-10 %', sourceUrl: 'https://tiktok.com/@ana/video/1', sourceTitle: '', creatorLink: null, note: null };
  const a = await createCode(db, { ...input, code: 'AAA', status: 'to_test' });
  const b = await createCode(db, { ...input, code: 'BBB', status: 'verified' });
  if (!a.ok || !b.ok) throw new Error('setup');
  return { db, a: a.data.id, b: b.data.id };
}

const NOW = new Date('2026-12-26T12:00:00Z');
const counters = (db: Db) => db.select().from(schema.dailyCounters);

describe('vote : compteurs du jour', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => { ctx = await setup(); }, 30_000);

  it('ajoute 1 à vote_up ou vote_down du jour, en plus des totaux du code', async () => {
    expect(await recordVote(ctx.db, ctx.a, true, NOW)).toEqual({ up: 1, down: 0 });
    await recordVote(ctx.db, ctx.a, true, NOW);
    await recordVote(ctx.db, ctx.a, false, NOW);
    const rows = (await counters(ctx.db)).map(row => `${row.day} ${row.metric} ${row.key === ctx.a ? 'a' : row.key} ${row.count}`).sort();
    expect(rows).toEqual(['2026-12-26 vote_down a 1', '2026-12-26 vote_up a 2']);
  });

  it('n’écrit rien pour un code masqué ou inconnu', async () => {
    expect(await recordVote(ctx.db, '00000000-0000-0000-0000-000000000000', true, NOW)).toBeNull();
    expect(await counters(ctx.db)).toHaveLength(0);
  });

  it('un compteur en panne ne fait pas échouer le vote', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await ctx.db.execute(sql`alter table daily_counters rename to daily_counters_off`);
    // Même sans la table des compteurs, le vote (totaux du code) doit passer.
    const votes = await recordVote(ctx.db, ctx.a, true, NOW);
    expect(votes).toEqual({ up: 1, down: 0 });
    expect(error).toHaveBeenCalledWith('vote counter failed', expect.anything());
    error.mockRestore();
  });

  it('les votes du jour ne comptent ni comme copies ni comme ouvertures dans l’audience', async () => {
    await recordVote(ctx.db, ctx.a, true, NOW);
    await recordVote(ctx.db, ctx.a, false, NOW);
    await bumpCounter(ctx.db, 'copy', ctx.a, NOW);
    const stats = await audienceStats(ctx.db, 7, NOW);
    expect(stats.totals).toEqual({ copies: 1, opens: 0, emptySearches: 0 });
    expect(stats.topTools).toEqual([]);
  });
});

describe('catalogue : retours sur 30 jours glissants', () => {
  it('lit les compteurs en une requête groupée, bornes en jours UTC', async () => {
    const { db, a, b } = await setup();
    const day = (offset: number) => new Date(NOW.getTime() - offset * 86_400_000);
    // Aujourd'hui et le jour -29 sont dans la fenêtre ; le jour -30 n'y est plus.
    await bumpCounter(db, 'vote_up', a, day(0));
    await bumpCounter(db, 'vote_up', a, day(29));
    await bumpCounter(db, 'vote_up', a, day(30));
    await bumpCounter(db, 'vote_down', a, day(1));
    await bumpCounter(db, 'vote_up', b, day(45));
    await bumpCounter(db, 'copy', b, day(0));
    const catalog = await loadCatalog(db, { now: NOW });
    const code = (id: string) => catalog.codes.find(item => item.id === id)!;
    expect(code(a).feedback).toEqual({ up: 2, down: 1 });
    expect(feedbackSentence(code(a).feedback)).toBe('A marché pour 2 personnes ces 30 derniers jours · 1 personne dit qu’il ne marche plus ce mois-ci');
    // Un code sans retour récent : pas de donnée, donc pas de phrase.
    expect(code(b).feedback).toBeUndefined();
    expect(feedbackSentence(code(b).feedback)).toBeNull();
  }, 30_000);

  it('ne fait pas une requête par code', async () => {
    const { db, a } = await setup();
    await bumpCounter(db, 'vote_up', a, NOW);
    let selects = 0;
    const counting = new Proxy(db, { get(target, prop, receiver) {
      if (prop === 'select') return (...args: unknown[]) => { selects++; return (target.select as (...a: unknown[]) => unknown)(...args); };
      return Reflect.get(target, prop, receiver);
    } }) as Db;
    await loadCatalog(counting, { now: NOW });
    const before = selects;
    const input = { toolSlug: 'nordvpn', creatorName: 'Ana', discount: '-5 %', sourceUrl: 'https://tiktok.com/@ana/video/2', sourceTitle: '', creatorLink: null, note: null };
    for (const code of ['C1', 'C2', 'C3']) await createCode(db, { ...input, code, status: 'verified' });
    selects = 0;
    await loadCatalog(counting, { now: NOW });
    expect(selects).toBe(before);
  }, 30_000);
});

describe('site : plus de pourcentage ni de total de votes', () => {
  const files = [
    'components/site/code-thumbs.tsx', 'components/site/vote-buttons.tsx', 'components/site/hero.tsx', 'components/site/explore.tsx',
    'components/site/boarding-coupon.tsx', 'app/(site)/tools/[slug]/page.tsx', 'app/(site)/about/page.tsx', 'app/(explore)/creators/[slug]/page.tsx',
  ];
  it.each(files)('%s n’affiche ni pourcentage de réussite ni total de votes', file => {
    const source = readFileSync(file, 'utf8');
    expect(source).not.toMatch(/k-meter|k-stage-badge|de réussite|ont voté|votes déjà|weightedSuccess|workedVotes|totalVotes|thumbsUpCount|votesSummary/);
    // Aucune expression affichée n'utilise `success` ou `votes` du code (ils servent seulement à classer).
    expect(source).not.toMatch(/\{[^{}]*\b(code|best|selected)\.(success|votes)\b[^{}]*\}/);
  });
});
