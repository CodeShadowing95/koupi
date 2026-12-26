import { describe, expect, it } from 'vitest';
import type { Code } from './data';
import { hasActiveCode, isSeasonOpen, seasonPaths, seasonRobots } from './season-window';

// Midi UTC = 13 h ou 14 h à Paris : le jour de Paris est le même que le jour UTC.
const at = (day: string) => new Date(`${day}T12:00:00Z`);

describe('isSeasonOpen', () => {
  it('opens Black Friday from 1 November to 2 December', () => {
    expect(isSeasonOpen('black-friday', at('2026-10-31'))).toBe(false);
    expect(isSeasonOpen('black-friday', at('2026-11-01'))).toBe(true);
    expect(isSeasonOpen('black-friday', at('2026-11-27'))).toBe(true);
    expect(isSeasonOpen('black-friday', at('2026-12-02'))).toBe(true);
    expect(isSeasonOpen('black-friday', at('2026-12-03'))).toBe(false);
  });

  it('opens Christmas from 1 to 26 December', () => {
    expect(isSeasonOpen('noel', at('2026-11-30'))).toBe(false);
    expect(isSeasonOpen('noel', at('2026-12-01'))).toBe(true);
    expect(isSeasonOpen('noel', at('2026-12-26'))).toBe(true);
    expect(isSeasonOpen('noel', at('2026-12-27'))).toBe(false);
    expect(isSeasonOpen('noel', at('2027-01-03'))).toBe(false);
  });

  it('opens the winter sales the day after Christmas until their last day', () => {
    expect(isSeasonOpen('soldes', at('2026-12-25'))).toBe(false);
    expect(isSeasonOpen('soldes', at('2026-12-26'))).toBe(true);
    expect(isSeasonOpen('soldes', at('2027-01-06'))).toBe(true);
    // 2027 : début mercredi 6 janvier, fin mardi 2 février.
    expect(isSeasonOpen('soldes', at('2027-02-02'))).toBe(true);
    expect(isSeasonOpen('soldes', at('2027-02-03'))).toBe(false);
    expect(isSeasonOpen('soldes', at('2027-07-01'))).toBe(false);
    expect(isSeasonOpen('soldes', at('2027-11-15'))).toBe(false);
  });

  it('reads the day in Paris, not in UTC', () => {
    // 31 octobre 23 h 30 UTC = 1er novembre 0 h 30 à Paris (heure d'hiver : 31 oct. 23 h UTC = 0 h Paris le 1er).
    expect(isSeasonOpen('black-friday', new Date('2026-10-31T23:30:00Z'))).toBe(true);
    expect(isSeasonOpen('black-friday', new Date('2026-12-02T23:30:00Z'))).toBe(false);
  });
});

const code = (over: Partial<Code> = {}): Pick<Code, 'status' | 'expiresOn'> => ({ status: 'verified', expiresOn: null, ...over });

describe('hasActiveCode', () => {
  const now = at('2026-11-20');
  it('needs a public code that is not expired', () => {
    expect(hasActiveCode([], now)).toBe(false);
    expect(hasActiveCode([code({ status: 'pending' })], now)).toBe(false);
    expect(hasActiveCode([code({ status: 'rejected' })], now)).toBe(false);
    expect(hasActiveCode([code({ expiresOn: '2026-11-19' })], now)).toBe(false);
    expect(hasActiveCode([code({ expiresOn: '2026-11-20' })], now)).toBe(true);
    expect(hasActiveCode([code({ status: 'to_test' })], now)).toBe(true);
    expect(hasActiveCode([code({ expiresOn: '2026-01-01' }), code({ expiresOn: null })], now)).toBe(true);
  });
});

describe('seasonRobots', () => {
  it('keeps the page indexable in season with an active code', () => {
    expect(seasonRobots('noel', at('2026-12-10'), true)).toBeUndefined();
  });
  it('asks robots not to index out of season', () => {
    expect(seasonRobots('noel', at('2026-06-10'), true)).toEqual({ index: false });
  });
  it('asks robots not to index in season without an active code', () => {
    expect(seasonRobots('noel', at('2026-12-10'), false)).toEqual({ index: false });
  });
});

describe('seasonRobots : toutes les pages', () => {
  it.each(['black-friday', 'noel', 'soldes'] as const)('%s : fermée aux robots l\'été, sans code actif', kind => {
    expect(seasonRobots(kind, at('2026-07-14'), true)).toEqual({ index: false });
    expect(seasonRobots(kind, at('2026-07-14'), false)).toEqual({ index: false });
  });
  it('chaque saison est ouverte à son tour', () => {
    expect(seasonRobots('black-friday', at('2026-11-27'), true)).toBeUndefined();
    expect(seasonRobots('soldes', at('2027-01-20'), true)).toBeUndefined();
    expect(seasonRobots('black-friday', at('2026-12-20'), true)).toEqual({ index: false });
  });
});

describe('seasonPaths', () => {
  const codes = [code()];
  it('lists only the open seasons', () => {
    expect(seasonPaths(codes, at('2026-12-10'))).toEqual(['/noel']);
    expect(seasonPaths(codes, at('2026-12-01'))).toEqual(['/black-friday', '/noel']);
    expect(seasonPaths(codes, at('2026-12-26'))).toEqual(['/noel', '/soldes']);
    expect(seasonPaths(codes, at('2026-06-10'))).toEqual([]);
  });
  it('lists nothing without an active code', () => {
    expect(seasonPaths([code({ status: 'pending' })], at('2026-12-10'))).toEqual([]);
  });
});
