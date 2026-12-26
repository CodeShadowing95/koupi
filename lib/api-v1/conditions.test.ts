import { describe, expect, it } from 'vitest';
import { EMPTY_CONDITIONS } from '../code-conditions';
import type { Catalog, Code } from '../data';
import { toCoupon } from './format';

const code: Code = {
  id: 'c1', tool: 'NordVPN', toolSlug: 'nordvpn', creator: 'Ana', creatorSlug: 'ana', code: 'MERCI20', discount: '-20 %', status: 'to_test',
  source: 'https://youtube.com/watch?v=a', sourceTitle: 'Vidéo', votes: 0, success: 0, lastTestedAt: null, paymentTestedAt: null, expiresOn: null, createdAt: '2026-01-01T00:00:00.000Z',
};
const ctx = { catalog: { categories: [], families: [], tools: [], codes: [], tracked: 0 } as Catalog, baseUrl: 'https://merkod.test', now: new Date('2026-12-01T00:00:00Z') };

describe('conditions de l’API v1', () => {
  it('reste null quand rien n’est connu : inconnu, pas « sans condition »', () => {
    expect(toCoupon(code, ctx).conditions).toBeNull();
    expect(toCoupon({ ...code, conditions: EMPTY_CONDITIONS }, ctx).conditions).toBeNull();
  });

  it('rend l’objet avec null pour chaque champ inconnu et false pour « non »', () => {
    expect(toCoupon({ ...code, conditions: { ...EMPTY_CONDITIONS, newCustomersOnly: false } }, ctx).conditions).toEqual({ newCustomersOnly: false, minPurchase: null, countries: null, discountKind: null });
    expect(toCoupon({ ...code, conditions: { newCustomersOnly: true, minPurchase: '30 €', countries: ['FR'], discountKind: 'percent' } }, ctx).conditions)
      .toEqual({ newCustomersOnly: true, minPurchase: '30 €', countries: ['FR'], discountKind: 'percent' });
  });
});
