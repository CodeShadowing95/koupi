import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import type { Code } from './data';
import { bumpCounter } from './audience';
import { catalogQuality, emptySearchesLast30Days, percentOf, topEmptySearches } from './catalog-quality';

const NOW = new Date('2026-06-15T10:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
let n = 0;
function code(over: Partial<Code>): Code {
  n += 1;
  return { id: `c${n}`, tool: 'T', toolSlug: 't', creator: 'A', creatorSlug: 'a', code: `X${n}`, discount: '-10 %', status: 'verified', source: 'https://x.test', sourceTitle: '', votes: 0, success: 0, lastTestedAt: null, paymentTestedAt: null, expiresOn: null, createdAt: daysAgo(100), ...over };
}

describe('catalogQuality', () => {
  it('compte seulement les codes publiés et non archivés', () => {
    const q = catalogQuality([code({ status: 'verified' }), code({ status: 'to_test' }), code({ status: 'pending' }), code({ status: 'rejected' }), code({ archived: true })], NOW);
    expect(q.published).toBe(2);
  });

  it('compte les tests de moins de 30 jours, bord compris, et ignore les jamais testés', () => {
    const q = catalogQuality([
      code({ lastTestedAt: daysAgo(5) }), code({ lastTestedAt: daysAgo(30) }), code({ lastTestedAt: daysAgo(31) }), code({ lastTestedAt: null }),
    ], NOW);
    expect(q).toMatchObject({ published: 4, freshlyTested: 2 });
  });

  it('compte les codes publiés expirés et sans date de fin', () => {
    const q = catalogQuality([
      code({ expiresOn: '2026-06-01' }), code({ expiresOn: '2026-06-15' }), code({ expiresOn: '2026-12-31' }), code({ expiresOn: null }),
      code({ status: 'pending', expiresOn: '2026-01-01' }), code({ archived: true, expiresOn: '2026-01-01' }), code({ status: 'rejected' }),
    ], NOW);
    expect(q).toMatchObject({ published: 4, expiredPublished: 1, withoutEndDate: 1 });
  });

  it('renvoie des zéros sans code', () => {
    expect(catalogQuality([], NOW)).toEqual({ published: 0, freshlyTested: 0, expiredPublished: 0, withoutEndDate: 0 });
  });
});

describe('percentOf', () => {
  it('arrondit, et renvoie null sans rien à comparer', () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 4)).toBe(0);
    expect(percentOf(4, 4)).toBe(100);
    expect(percentOf(0, 0)).toBeNull();
  });
});

describe('topEmptySearches', () => {
  it('garde les 10 plus fréquentes, triées, sans les comptes à zéro', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ query: `q${String(i).padStart(2, '0')}`, count: i + 1, tool: null }));
    const top = topEmptySearches([...rows, { query: 'zero', count: 0 }]);
    expect(top).toHaveLength(10);
    expect(top[0]).toEqual({ query: 'q11', count: 12, tool: null });
    expect(top.at(-1)).toEqual({ query: 'q02', count: 3, tool: null });
  });

  it('départage à égalité par ordre alphabétique', () => {
    expect(topEmptySearches([{ query: 'b', count: 2, tool: null }, { query: 'a', count: 2, tool: null }]).map(item => item.query)).toEqual(['a', 'b']);
  });
});

describe('emptySearchesLast30Days', () => {
  it('additionne les recherches vides des 30 derniers jours seulement', async () => {
    const db = drizzle(new PGlite(), { schema }) as unknown as Db;
    await migrate(db as never, { migrationsFolder: 'db/migrations' });
    const at = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
    await bumpCounter(db, 'search_empty', 'canva', at(0));
    await bumpCounter(db, 'search_empty', 'canva', at(29));
    await bumpCounter(db, 'search_empty', 'canva', at(30));
    await bumpCounter(db, 'search_empty', 'figma', at(3));
    await bumpCounter(db, 'copy', 'canva', at(1));
    await bumpCounter(db, 'search_empty', 'notion', at(2));
    await bumpCounter(db, 'search_empty', 'old tool', at(2));
    await db.insert(schema.categories).values({ slug: 'notes', name: 'Notes' });
    await db.insert(schema.tools).values({ slug: 'notion', name: 'Notion', categorySlug: 'notes', website: 'https://notion.so' });
    await db.insert(schema.tools).values({ slug: 'old-tool', name: 'Old Tool', categorySlug: 'notes', website: 'https://old.example', archivedAt: new Date() });
    const rows = await emptySearchesLast30Days(db, NOW);
    expect(topEmptySearches(rows)).toEqual([
      { query: 'canva', count: 2, tool: null },
      { query: 'figma', count: 1, tool: null },
      { query: 'notion', count: 1, tool: 'Notion' }, // déjà ajouté : pas de bouton d'ajout
      { query: 'old tool', count: 1, tool: null }, // l'outil existe mais il est archivé
    ]);
  }, 60_000);
});
