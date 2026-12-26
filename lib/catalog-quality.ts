// Qualité du catalogue, pour le bloc « Qualité du catalogue » de Statistiques.
// Des comptes exacts sur les codes publiés (vérifiés ou à tester, non archivés) : rien n'est estimé, et sans donnée on le dit.
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { dailyCounters, tools } from '@/db/schema';
import type { Code } from './data';
import { isPublic } from './data';
import { RETEST_DAYS } from './admin-stats';
import { expiryOf } from './code-expiry';
import { dayOf, normalizeQuery } from './audience';

const DAY = 86_400_000;
export const QUALITY_SEARCH_DAYS = 30;
export const QUALITY_TOP_SEARCHES = 10;

export type CatalogQuality = {
  /** Codes publiés : vérifiés ou à tester, non archivés. */
  published: number;
  /** Publiés dont le dernier test date de moins de RETEST_DAYS jours. */
  freshlyTested: number;
  /** Publiés dont la date de fin est passée. */
  expiredPublished: number;
  /** Publiés sans date de fin. */
  withoutEndDate: number;
};

export function catalogQuality(codes: Code[], now = new Date()): CatalogQuality {
  const limit = now.getTime() - RETEST_DAYS * DAY;
  const published = codes.filter(code => !code.archived && isPublic(code));
  return {
    published: published.length,
    freshlyTested: published.filter(code => code.lastTestedAt !== null && new Date(code.lastTestedAt).getTime() >= limit).length,
    expiredPublished: published.filter(code => expiryOf(code.expiresOn, now).state === 'expired').length,
    withoutEndDate: published.filter(code => expiryOf(code.expiresOn, now).state === 'none').length,
  };
}

/** Pourcentage entier, ou null quand il n'y a rien à comparer (jamais 0 % inventé). */
export function percentOf(part: number, total: number): number | null {
  return total > 0 ? Math.round((part / total) * 100) : null;
}

/** tool : nom de l'outil du catalogue (non archivé) qui porte déjà ce nom, null si la recherche demande un outil absent. */
export type EmptySearch = { query: string; count: number; tool: string | null };

/** Les recherches sans résultat les plus fréquentes : par nombre décroissant, puis par ordre alphabétique. */
export function topEmptySearches<T extends { query: string; count: number }>(searches: T[], limit = QUALITY_TOP_SEARCHES): T[] {
  return searches.filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count || a.query.localeCompare(b.query, 'fr')).slice(0, limit);
}

/** Recherches sans résultat des QUALITY_SEARCH_DAYS derniers jours (aujourd'hui compris), regroupées par recherche. */
export async function emptySearchesLast30Days(db: Db, now = new Date()): Promise<EmptySearch[]> {
  const first = dayOf(new Date(now.getTime() - (QUALITY_SEARCH_DAYS - 1) * DAY));
  const rows = await db.select({ query: dailyCounters.key, count: sql<number>`sum(${dailyCounters.count})::int` }).from(dailyCounters)
    .where(and(eq(dailyCounters.metric, 'search_empty'), gte(dailyCounters.day, first))).groupBy(dailyCounters.key);
  // Comme dans Audience : un outil ajouté depuis la recherche ne doit plus être proposé à l'ajout, on le reconnaît à son nom.
  const names = rows.length
    ? new Map((await db.select({ name: tools.name }).from(tools).where(isNull(tools.archivedAt))).map(tool => [normalizeQuery(tool.name), tool.name]))
    : new Map<string, string>();
  return rows.map(row => ({ query: row.query, count: Number(row.count), tool: names.get(normalizeQuery(row.query)) ?? null }));
}
