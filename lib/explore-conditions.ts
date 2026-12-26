import type { Code } from './data';
import { countryName } from './code-conditions';

// Filtres « Nouveaux clients » et « Pays » de l'Explorer (lot B2). Ils n'apparaissent que s'ils réduisent vraiment la liste :
// il faut au moins MIN_CODES_FOR_FILTER codes qui portent l'information. Un code sans l'information (inconnue) n'est jamais
// compté comme « oui » : filtrer les écarte.

export const MIN_CODES_FOR_FILTER = 10;

export type ConditionFilters = { newCustomers: boolean; country: string };
export const NO_CONDITION_FILTERS: ConditionFilters = { newCustomers: false, country: '' };

export type ConditionFilterOptions = {
  /** Nombre de codes « nouveaux clients » si le filtre vaut la peine d'être montré, sinon null. */
  newCustomers: number | null;
  /** Pays portés par au moins MIN_CODES_FOR_FILTER codes, les plus fournis d'abord. */
  countries: { code: string; name: string; count: number }[];
};

/** Les filtres à proposer d'après les codes du comptoir. */
export function conditionFilterOptions(codes: Pick<Code, 'conditions'>[]): ConditionFilterOptions {
  let newCustomers = 0;
  const byCountry = new Map<string, number>();
  for (const code of codes) {
    if (code.conditions?.newCustomersOnly === true) newCustomers += 1;
    for (const country of code.conditions?.countries ?? []) byCountry.set(country, (byCountry.get(country) ?? 0) + 1);
  }
  return {
    newCustomers: newCustomers >= MIN_CODES_FOR_FILTER ? newCustomers : null,
    countries: [...byCountry]
      .filter(([, count]) => count >= MIN_CODES_FOR_FILTER)
      .map(([code, count]) => ({ code, name: countryName(code), count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr')),
  };
}

/**
 * Les filtres vraiment actifs : un filtre dont le chip n'est pas montré (moins de MIN_CODES_FOR_FILTER codes) est ignoré,
 * même s'il vient de l'adresse (?nc=1, ?country=XX), pour ne jamais vider la liste sans que le visiteur puisse le défaire.
 */
export function effectiveConditionFilters(filters: ConditionFilters, options: ConditionFilterOptions): ConditionFilters {
  return {
    newCustomers: filters.newCustomers && options.newCustomers !== null,
    country: options.countries.some(country => country.code === filters.country) ? filters.country : '',
  };
}

/** Garde les codes qui répondent aux filtres choisis ; sans filtre, la liste est rendue telle quelle. */
export function applyConditionFilters<T extends Pick<Code, 'conditions'>>(codes: T[], filters: ConditionFilters): T[] {
  if (!filters.newCustomers && !filters.country) return codes;
  return codes.filter(code => (!filters.newCustomers || code.conditions?.newCustomersOnly === true) && (!filters.country || (code.conditions?.countries ?? []).includes(filters.country)));
}

/** ?nc=1&country=FR. Une valeur inconnue est ignorée. */
export function parseConditionFilters(params: Record<string, string | string[] | undefined>): ConditionFilters {
  const country = typeof params.country === 'string' ? params.country.trim().toUpperCase() : '';
  return { newCustomers: params.nc === '1', country: /^[A-Z]{2}$/.test(country) ? country : '' };
}

export function conditionFiltersToParams(filters: ConditionFilters, into: URLSearchParams): URLSearchParams {
  if (filters.newCustomers) into.set('nc', '1');
  if (filters.country) into.set('country', filters.country);
  return into;
}
