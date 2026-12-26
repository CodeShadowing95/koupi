import { describe, expect, it } from 'vitest';
import type { Code } from './data';
import { searchableDiscount, sortToolCodes, splitToolCodes, toolEmptyState, toolPageDescription, toolPageTitle, votesSummary } from './tool-page';

const base: Code = {
  id: '1', tool: 'NordVPN', toolSlug: 'nordvpn', creator: 'Tutorial Stack', creatorSlug: 'tutorial-stack', code: 'YTSTACK',
  discount: '76 % + 4 mois offerts', status: 'verified', source: 'https://youtu.be/x', sourceTitle: 'Vidéo', votes: 7, success: 86,
  lastTestedAt: '2026-11-02T10:00:00.000Z', paymentTestedAt: null, expiresOn: null, createdAt: '2026-10-01T00:00:00.000Z',
};
const now = new Date('2026-11-03T12:00:00Z');

describe('fiche outil', () => {
  it('met le code vérifié et encore valable devant, puis le meilleur taux de réussite', () => {
    const toTest = { ...base, id: 'a', status: 'to_test' as const, success: 100 };
    const expired = { ...base, id: 'b', expiresOn: '2026-10-01', success: 99 };
    const verified = { ...base, id: 'c', success: 50 };
    expect(sortToolCodes([toTest, expired, verified], now).map(code => code.id)).toEqual(['c', 'a', 'b']);
  });

  it('titre de page : outil et réduction du meilleur code', () => {
    expect(toolPageTitle('NordVPN', base, 'novembre 2026')).toBe('Code promo NordVPN novembre 2026 : 76 % + 4 mois offerts · Merkod');
    expect(toolPageTitle('NordVPN', undefined, 'novembre 2026')).toBe('Code promo NordVPN novembre 2026 · Merkod');
  });

  it('ne met pas un texte de remplacement dans le titre ni la description', () => {
    expect(toolPageTitle('Lemfi', { discount: 'Offre du créateur' }, 'novembre 2026')).toBe('Code promo Lemfi novembre 2026 · Merkod');
    expect(toolPageTitle('Holy', { discount: 'Voir la vidéo' }, 'novembre 2026')).toBe('Code promo Holy novembre 2026 · Merkod');
    expect(toolPageDescription('Lemfi', { ...base, discount: 'Offre du créateur' }, 3)).toBe('Code promo Lemfi de Tutorial Stack, et 2 autres codes de créateurs. Chaque code est relié à la vidéo d’où il vient.');
  });

  it('garde une réduction qui dit ce qu’on gagne, si elle tient dans un titre', () => {
    expect(searchableDiscount('-20 %')).toBe('-20 %');
    expect(searchableDiscount('3 mois offerts')).toBe('3 mois offerts');
    expect(searchableDiscount('Essai gratuit prolongé')).toBe('Essai gratuit prolongé');
    expect(searchableDiscount('Offre partenaire')).toBeNull();
    expect(searchableDiscount('20 % sur tous les plans annuels et mensuels, sans engagement')).toBeNull();
  });

  it('description : créateur, réduction et niveau de vérification', () => {
    expect(toolPageDescription('NordVPN', base, 1)).toBe('Code promo NordVPN de Tutorial Stack : 76 % + 4 mois offerts. Source vérifiée par Merkod, reliée à la vidéo d’où vient le code.');
    expect(toolPageDescription('NordVPN', { ...base, status: 'to_test' }, 3)).toBe('Code promo NordVPN de Tutorial Stack : 76 % + 4 mois offerts, et 2 autres codes de créateurs. Chaque code est relié à la vidéo d’où il vient.');
    expect(toolPageDescription('NordVPN', undefined, 0)).toBe('Pas encore de code promo NordVPN donné par un créateur. Tu en connais un ? Propose-le, Merkod le vérifie.');
  });

  it('résumé des votes : rien sous 3 votes', () => {
    expect(votesSummary({ votes: 2, success: 100 })).toBeNull();
    expect(votesSummary({ votes: 7, success: 86 })).toBe('Marche pour 86 % des 7 personnes qui ont voté');
  });
});

describe('fiche outil : codes expirés', () => {
  const live = { ...base, id: 'live', success: 60 };
  const old = { ...base, id: 'old', expiresOn: '2026-10-01', success: 99 };
  const older = { ...base, id: 'older', expiresOn: '2026-09-01', success: 99 };

  it('sort les codes expirés de la liste principale et les range du plus récent au plus ancien', () => {
    const { active, expired } = splitToolCodes([older, live, old], now);
    expect(active.map(code => code.id)).toEqual(['live']);
    expect(expired.map(code => code.id)).toEqual(['old', 'older']);
  });

  it('trie les codes en cours : vérifié d’abord, puis meilleur taux', () => {
    const toTest = { ...base, id: 'toTest', status: 'to_test' as const, success: 100 };
    expect(splitToolCodes([toTest, live, old], now).active.map(code => code.id)).toEqual(['live', 'toTest']);
  });

  it('état vide utile quand tous les codes sont expirés', () => {
    const state = toolEmptyState(0, 2);
    expect(state?.title).toBe('Pas de code actif en ce moment.');
    expect(state?.text).toContain('Propose-le');
  });
  it('état vide simple sans aucun code, et rien quand un code est en cours', () => {
    expect(toolEmptyState(0, 0)?.title).toBe('Aucun code pour cet outil pour l’instant.');
    expect(toolEmptyState(1, 3)).toBeNull();
  });
  it('description de page quand tous les codes sont expirés', () => {
    expect(toolPageDescription('NordVPN', undefined, 0, 2)).toContain('actif en ce moment');
    expect(toolPageDescription('NordVPN', undefined, 0)).toContain('Pas encore de code promo');
  });
});
