import { describe, expect, it } from 'vitest';
import { aggregateFeedback, feedbackPhrases, feedbackSentence, feedbackSinceDay, sumFeedback } from './recent-feedback';

describe('feedbackSinceDay', () => {
  it('compte 30 jours glissants : aujourd’hui et les 29 jours d’avant (jours UTC)', () => {
    expect(feedbackSinceDay(new Date('2026-12-26T12:00:00Z'))).toBe('2026-11-27');
    expect(feedbackSinceDay(new Date('2026-12-26T23:59:59Z'))).toBe('2026-11-27');
    expect(feedbackSinceDay(new Date('2026-12-26T00:00:00Z'))).toBe('2026-11-27');
  });
  it('passe le changement de mois et d’année', () => {
    expect(feedbackSinceDay(new Date('2027-01-15T10:00:00Z'))).toBe('2026-12-17');
  });
});

describe('aggregateFeedback', () => {
  it('additionne les votes par code et ignore les autres mesures', () => {
    const map = aggregateFeedback([
      { metric: 'vote_up', key: 'a', count: 2 },
      { metric: 'vote_up', key: 'a', count: 1 },
      { metric: 'vote_down', key: 'a', count: 4 },
      { metric: 'vote_down', key: 'b', count: 1 },
      { metric: 'copy', key: 'a', count: 99 },
      { metric: 'open', key: 'c', count: 5 },
    ]);
    expect(map.get('a')).toEqual({ up: 3, down: 4 });
    expect(map.get('b')).toEqual({ up: 0, down: 1 });
    expect(map.has('c')).toBe(false);
  });
  it('ne crée pas d’entrée pour un compteur vide ou invalide', () => {
    expect(aggregateFeedback([{ metric: 'vote_up', key: 'a', count: 0 }, { metric: 'vote_up', key: 'b', count: Number.NaN }]).size).toBe(0);
  });
});

describe('feedbackPhrases', () => {
  it('ne dit rien sans retour récent', () => {
    expect(feedbackPhrases(undefined)).toEqual([]);
    expect(feedbackPhrases({ up: 0, down: 0 })).toEqual([]);
    expect(feedbackSentence({ up: 0, down: 0 })).toBeNull();
  });
  it('accorde au singulier et au pluriel', () => {
    expect(feedbackPhrases({ up: 1, down: 0 })).toEqual(['A marché pour 1 personne ces 30 derniers jours']);
    expect(feedbackPhrases({ up: 3, down: 0 })).toEqual(['A marché pour 3 personnes ces 30 derniers jours']);
    expect(feedbackPhrases({ up: 0, down: 1 })).toEqual(['1 personne dit qu’il ne marche plus ce mois-ci']);
    expect(feedbackPhrases({ up: 0, down: 2 })).toEqual(['2 personnes disent qu’il ne marche plus ce mois-ci']);
  });
  it('donne les deux phrases quand les deux sens existent, « a marché » d’abord', () => {
    expect(feedbackSentence({ up: 3, down: 1 })).toBe('A marché pour 3 personnes ces 30 derniers jours · 1 personne dit qu’il ne marche plus ce mois-ci');
  });
  it('n’affiche jamais de pourcentage ni de total', () => {
    expect(feedbackSentence({ up: 7, down: 3 })).not.toMatch(/%|sur 10|total|votes/);
  });
});

describe('sumFeedback', () => {
  it('additionne plusieurs codes, en ignorant ceux sans retour', () => {
    expect(sumFeedback([{ up: 2, down: 0 }, undefined, { up: 1, down: 3 }])).toEqual({ up: 3, down: 3 });
  });
});
