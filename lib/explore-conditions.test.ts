import { describe, expect, it } from 'vitest';
import type { CodeConditions } from './code-conditions';
import { EMPTY_CONDITIONS } from './code-conditions';
import { applyConditionFilters, effectiveConditionFilters, conditionFilterOptions, conditionFiltersToParams, MIN_CODES_FOR_FILTER, NO_CONDITION_FILTERS, parseConditionFilters } from './explore-conditions';

type Item = { id: string; conditions?: CodeConditions };
const item = (id: string, conditions?: Partial<CodeConditions>): Item => ({ id, ...(conditions ? { conditions: { ...EMPTY_CONDITIONS, ...conditions } } : {}) });
const many = (count: number, make: (index: number) => Item) => Array.from({ length: count }, (_, index) => make(index));

describe('conditionFilterOptions', () => {
  it('masque tout sous le seuil de 10 codes', () => {
    const codes = many(MIN_CODES_FOR_FILTER - 1, i => item(`a${i}`, { newCustomersOnly: true, countries: ['FR'] }));
    expect(conditionFilterOptions(codes)).toEqual({ newCustomers: null, countries: [] });
  });

  it('montre le filtre dès 10 codes « nouveaux clients » ; « non » et « inconnu » ne comptent pas', () => {
    const codes = [...many(10, i => item(`y${i}`, { newCustomersOnly: true })), ...many(30, i => item(`n${i}`, { newCustomersOnly: false })), ...many(30, i => item(`u${i}`))];
    expect(conditionFilterOptions(codes).newCustomers).toBe(10);
  });

  it('ne garde que les pays portés par au moins 10 codes, les plus fournis d’abord', () => {
    const codes = [...many(12, i => item(`f${i}`, { countries: ['FR', 'BE'] })), ...many(3, i => item(`c${i}`, { countries: ['CA'] })), ...many(2, i => item(`b${i}`, { countries: ['BE'] })), ...many(1, i => item('x' + i, { countries: ['DE'] }))];
    expect(conditionFilterOptions(codes).countries).toEqual([{ code: 'FR', name: 'France', count: 12 }, { code: 'BE', name: 'Belgique', count: 14 }].sort((a, b) => b.count - a.count));
  });
});

describe('applyConditionFilters', () => {
  const codes = [item('a', { newCustomersOnly: true, countries: ['FR'] }), item('b', { newCustomersOnly: false, countries: ['FR', 'BE'] }), item('c'), item('d', { newCustomersOnly: true })];
  const ids = (list: Item[]) => list.map(code => code.id);

  it('rend la liste telle quelle sans filtre', () => {
    expect(applyConditionFilters(codes, NO_CONDITION_FILTERS)).toBe(codes);
  });

  it('filtre les nouveaux clients : « non » et « inconnu » sont écartés', () => {
    expect(ids(applyConditionFilters(codes, { newCustomers: true, country: '' }))).toEqual(['a', 'd']);
  });

  it('filtre par pays : un code sans pays connu est écarté', () => {
    expect(ids(applyConditionFilters(codes, { newCustomers: false, country: 'FR' }))).toEqual(['a', 'b']);
    expect(ids(applyConditionFilters(codes, { newCustomers: true, country: 'FR' }))).toEqual(['a']);
    expect(ids(applyConditionFilters(codes, { newCustomers: false, country: 'BE' }))).toEqual(['b']);
  });
});

describe('adresse', () => {
  it('lit et écrit les filtres, et ignore une valeur invalide', () => {
    expect(parseConditionFilters({ nc: '1', country: 'fr' })).toEqual({ newCustomers: true, country: 'FR' });
    expect(parseConditionFilters({ nc: 'oui', country: ['FR'] })).toEqual(NO_CONDITION_FILTERS);
    expect(parseConditionFilters({ country: 'FRA' })).toEqual(NO_CONDITION_FILTERS);
    expect(conditionFiltersToParams({ newCustomers: true, country: 'FR' }, new URLSearchParams('shelf=fresh')).toString()).toBe('shelf=fresh&nc=1&country=FR');
    expect(conditionFiltersToParams(NO_CONDITION_FILTERS, new URLSearchParams()).toString()).toBe('');
  });
});

describe('effectiveConditionFilters', () => {
  const none = { newCustomers: null, countries: [] };
  const some = { newCustomers: 12, countries: [{ code: 'FR', name: 'France', count: 12 }] };

  it('ignore les paramètres d’adresse quand le filtre n’est pas montré (sous le seuil)', () => {
    expect(effectiveConditionFilters({ newCustomers: true, country: 'FR' }, none)).toEqual(NO_CONDITION_FILTERS);
    const codes = many(3, i => item(`a${i}`, { newCustomersOnly: true, countries: ['FR'] }));
    const active = effectiveConditionFilters({ newCustomers: true, country: 'FR' }, conditionFilterOptions(codes));
    expect(applyConditionFilters(codes, active)).toBe(codes);
  });

  it('garde les filtres montrés et écarte un pays absent des options', () => {
    expect(effectiveConditionFilters({ newCustomers: true, country: 'FR' }, some)).toEqual({ newCustomers: true, country: 'FR' });
    expect(effectiveConditionFilters({ newCustomers: false, country: 'DE' }, some)).toEqual(NO_CONDITION_FILTERS);
  });
});
