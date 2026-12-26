import { describe, expect, it } from 'vitest';
import { DISCOUNT_KINDS, EMPTY_CONDITIONS, MIN_PURCHASE_MAX, parseCodeConditions } from './code-conditions';

describe('parseCodeConditions', () => {
  it('garde « inconnu » (nul) quand rien n’est renseigné', () => {
    expect(parseCodeConditions({})).toEqual({ ok: true, value: EMPTY_CONDITIONS });
    expect(parseCodeConditions(undefined)).toEqual({ ok: true, value: EMPTY_CONDITIONS });
    expect(parseCodeConditions({ newCustomersOnly: null, minPurchase: '', countries: [], discountKind: null })).toEqual({ ok: true, value: EMPTY_CONDITIONS });
  });

  it('accepte des conditions complètes et les normalise', () => {
    expect(parseCodeConditions({ newCustomersOnly: true, minPurchase: '  30 €  ', countries: ['fr', 'BE', 'fr'], discountKind: 'percent' })).toEqual({
      ok: true,
      value: { newCustomersOnly: true, minPurchase: '30 €', countries: ['FR', 'BE'], discountKind: 'percent' },
    });
  });

  it('distingue « non » (false) de « inconnu » (null)', () => {
    const result = parseCodeConditions({ newCustomersOnly: false });
    expect(result).toEqual({ ok: true, value: { ...EMPTY_CONDITIONS, newCustomersOnly: false } });
  });

  it('refuse un booléen qui n’en est pas un', () => {
    expect(parseCodeConditions({ newCustomersOnly: 'oui' }).ok).toBe(false);
  });

  it('refuse un achat minimum trop long ou qui n’est pas du texte', () => {
    expect(parseCodeConditions({ minPurchase: 'x'.repeat(MIN_PURCHASE_MAX + 1) }).ok).toBe(false);
    expect(parseCodeConditions({ minPurchase: 30 }).ok).toBe(false);
    expect(parseCodeConditions({ minPurchase: 'x'.repeat(MIN_PURCHASE_MAX) }).ok).toBe(true);
  });

  it('refuse des pays qui ne sont pas des codes ISO à 2 lettres', () => {
    expect(parseCodeConditions({ countries: ['FRA'] }).ok).toBe(false);
    expect(parseCodeConditions({ countries: ['F1'] }).ok).toBe(false);
    expect(parseCodeConditions({ countries: 'FR' }).ok).toBe(false);
    expect(parseCodeConditions({ countries: [12] }).ok).toBe(false);
  });

  it('refuse un type de remise inconnu et accepte chacun des connus', () => {
    expect(parseCodeConditions({ discountKind: 'gratuit' }).ok).toBe(false);
    for (const kind of DISCOUNT_KINDS) expect(parseCodeConditions({ discountKind: kind }).ok).toBe(true);
    expect([...DISCOUNT_KINDS]).toEqual(['percent', 'amount', 'free_trial', 'free_shipping', 'other']);
  });

  it('refuse une entrée qui n’est pas un objet', () => {
    expect(parseCodeConditions('x').ok).toBe(false);
    expect(parseCodeConditions([]).ok).toBe(false);
  });
});
