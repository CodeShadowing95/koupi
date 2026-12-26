// Fenêtres des pages saisonnières (/black-friday, /noel, /soldes, /@nom/[season]) : hors saison, ou sans aucun code actif,
// la page reste accessible (les liens partagés ne cassent pas) mais demande aux robots de ne pas l'indexer et sort du sitemap.
// Les jours sont ceux de Paris. Le mois et le jour (« 11-01 ») se comparent comme du texte.
import type { Metadata } from 'next';
import { isPublic, type Code } from './data';
import { expiryOf, todayInParis } from './code-expiry';
import { routes } from './routes';
import { winterSalesEnd } from './sales';

export type SeasonWindowKind = 'black-friday' | 'noel' | 'soldes';

/**
 * Black Friday : du 1er novembre au 2 décembre (la bannière du site s'ouvre le 1er novembre ; le Cyber Monday tombe au plus
 * tard le 30 novembre, deux jours de marge pour les derniers achats).
 * Noël : du 1er au 26 décembre (le mois de la recherche de cadeaux, jusqu'au lendemain de Noël).
 * Soldes : à partir du 26 décembre, comme la bannière, jusqu'au dernier jour des soldes d'hiver légaux (lib/sales.ts,
 * Code de commerce D310-15-2). Les soldes d'été n'ont pas de page : /soldes ne parle que des soldes d'hiver.
 */
export function isSeasonOpen(kind: SeasonWindowKind, now: Date = new Date()): boolean {
  const day = todayInParis(now);
  const monthDay = day.slice(5);
  if (kind === 'black-friday') return monthDay >= '11-01' && monthDay <= '12-02';
  if (kind === 'noel') return monthDay >= '12-01' && monthDay <= '12-26';
  return monthDay >= '12-26' || day <= winterSalesEnd(Number(day.slice(0, 4))).toISOString().slice(0, 10);
}

/** Vrai s'il existe au moins un code public (vérifié ou à tester) dont la date de fin n'est pas passée. */
export function hasActiveCode(codes: Pick<Code, 'status' | 'expiresOn'>[], now: Date = new Date()): boolean {
  return codes.some(code => isPublic(code) && expiryOf(code.expiresOn, now).state !== 'expired');
}

/** Consigne pour les robots : « pas d'indexation » hors saison ou sans code actif, rien à dire sinon. */
export function seasonRobots(kind: SeasonWindowKind, now: Date, hasCodes: boolean): Metadata['robots'] | undefined {
  return isSeasonOpen(kind, now) && hasCodes ? undefined : { index: false };
}

const SEASON_PATH: Record<SeasonWindowKind, string> = { 'black-friday': routes.blackFriday, noel: routes.christmas, soldes: routes.sales };

/** Les pages saisonnières à lister dans le sitemap : celles de la saison ouverte, quand il y a un code actif à montrer. */
export function seasonPaths(codes: Pick<Code, 'status' | 'expiresOn'>[], now: Date = new Date()): string[] {
  if (!hasActiveCode(codes, now)) return [];
  return (Object.keys(SEASON_PATH) as SeasonWindowKind[]).filter(kind => isSeasonOpen(kind, now)).map(kind => SEASON_PATH[kind]);
}
