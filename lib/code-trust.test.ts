import { describe, expect, it } from 'vitest';
import { buildTrustFacts, frenchDay, trustRows, TRUST_NOTE, TRUST_SUMMARY } from './code-trust';
import type { Code } from './data';

const base: Parameters<typeof trustRows>[0] = {
  status: 'verified', creator: 'Ana', source: 'https://youtube.com/watch?v=a', sourceTitle: 'Mon setup', createdAt: '2026-03-03T10:00:00Z',
  lastTestedAt: null, paymentTestedAt: null,
};
const keys = (code: Parameters<typeof trustRows>[0]) => trustRows(code).map(row => row.key);

describe('frenchDay', () => {
  it('écrit le jour en français, à Paris', () => {
    expect(frenchDay('2026-03-03T10:00:00Z')).toBe('3 mars 2026');
    expect(frenchDay('2026-12-31T23:30:00Z')).toBe('1er janvier 2027');
    expect(frenchDay('2026-03-11T10:00:00Z')).toBe('11 mars 2026');
  });
  it('reste vide pour une date absente ou illisible', () => {
    expect(frenchDay(null)).toBe('');
    expect(frenchDay(undefined)).toBe('');
    expect(frenchDay('pas une date')).toBe('');
  });
});

describe('trustRows', () => {
  it('ne garde que la source et la date d’ajout quand rien d’autre n’est connu', () => {
    const rows = trustRows(base);
    expect(rows.map(row => row.key)).toEqual(['source', 'added']);
    expect(rows[0]).toMatchObject({ text: 'Donné par Ana, dans « Mon setup »', href: 'https://youtube.com/watch?v=a' });
    expect(rows[1].text).toBe('le 3 mars 2026');
  });

  it('crédite Merkod pour un code trouvé sans créateur, et omet le titre vide', () => {
    expect(trustRows({ ...base, foundByMerkod: true, sourceTitle: '  ' })[0].text).toBe('Trouvé par Merkod');
  });

  it('n’offre pas de lien pour une source qui n’est pas en http(s)', () => {
    expect(trustRows({ ...base, source: 'javascript:alert(1)' })[0].href).toBeUndefined();
  });

  it('range les lignes dans l’ordre : source, ajout, contrôle, paiement, analyse, retours, signalement, conditions', () => {
    const full = {
      ...base, lastTestedAt: '2026-04-01T08:00:00Z', paymentTestedAt: '2026-04-02T08:00:00Z', feedback: { up: 2, down: 1 },
      conditions: { newCustomersOnly: true, minPurchase: null, countries: null, discountKind: null },
      trust: { handVerifiedAt: '2026-04-01T08:00:00Z', sourceCheckedAt: '2026-04-03T08:00:00Z', sourceCheckedWithAi: true, reportedAt: '2026-04-04T08:00:00Z' },
    };
    expect(keys(full)).toEqual(['source', 'added', 'tested', 'payment', 'check', 'feedback', 'report', 'conditions']);
  });

  it('dit la méthode de l’analyse : avec l’aide de l’IA seulement quand elle a servi', () => {
    const withAi = trustRows({ ...base, trust: { sourceCheckedAt: '2026-04-03T08:00:00Z', sourceCheckedWithAi: true } }).find(row => row.key === 'check');
    const without = trustRows({ ...base, trust: { sourceCheckedAt: '2026-04-03T08:00:00Z', sourceCheckedWithAi: false } }).find(row => row.key === 'check');
    expect(withAi?.text).toBe('Dernière analyse le 3 avril 2026, avec l’aide de l’IA');
    expect(without?.text).toBe('Dernière analyse automatique le 3 avril 2026');
    expect(without?.text).not.toMatch(/IA/);
  });

  it('ne dit « vérifiée à la main » que pour un code vérifié avec une action « vérifié » datée, jamais d’après lastTestedAt', () => {
    const withLog = { ...base, lastTestedAt: '2026-04-09T08:00:00Z', trust: { handVerifiedAt: '2026-04-01T08:00:00Z' } };
    expect(trustRows(withLog).find(row => row.key === 'tested')?.text).toBe('Source vérifiée à la main par Merkod le 1er avril 2026');
    expect(keys({ ...base, lastTestedAt: '2026-04-01T08:00:00Z' })).not.toContain('tested');
    expect(keys({ ...withLog, status: 'pending' })).not.toContain('tested');
  });

  it('un code à tester le dit, avec le dernier test s’il y en a un', () => {
    expect(trustRows({ ...base, status: 'to_test' }).find(row => row.key === 'tested')?.text).toBe('Pas encore vérifié par Merkod');
    expect(trustRows({ ...base, status: 'to_test', lastTestedAt: '2026-04-01T08:00:00Z' }).find(row => row.key === 'tested')?.text).toBe('À retester : le dernier test de Merkod date du 1er avril 2026');
  });

  it('n’affiche le test au paiement que pour un code vérifié qui en a un', () => {
    expect(keys({ ...base, status: 'to_test', paymentTestedAt: '2026-04-02T08:00:00Z' })).not.toContain('payment');
    expect(trustRows({ ...base, paymentTestedAt: '2026-04-02T08:00:00Z' }).find(row => row.key === 'payment')?.text).toContain('2 avril 2026');
  });

  it('reprend les retours datés du lot précédent, au singulier comme au pluriel', () => {
    expect(trustRows({ ...base, feedback: { up: 1, down: 0 } }).find(row => row.key === 'feedback')?.text).toBe('A marché pour 1 personne ces 30 derniers jours');
    expect(trustRows({ ...base, feedback: { up: 3, down: 0 } }).find(row => row.key === 'feedback')?.text).toBe('A marché pour 3 personnes ces 30 derniers jours');
    expect(keys({ ...base, feedback: { up: 0, down: 0 } })).not.toContain('feedback');
  });

  it('reprend les conditions connues, sans rien écrire quand aucune ne l’est', () => {
    const cond = trustRows({ ...base, conditions: { newCustomersOnly: true, minPurchase: '30 €', countries: ['FR'], discountKind: 'percent' } }).find(row => row.key === 'conditions');
    expect(cond?.text).toBe('Nouveaux clients · Dès 30 € · France · Pourcentage');
    expect(keys({ ...base, conditions: { newCustomersOnly: false, minPurchase: null, countries: null, discountKind: null } })).not.toContain('conditions');
  });

  it('peut taire la phrase des retours quand elle est déjà affichée au-dessus', () => {
    const code = { ...base, feedback: { up: 2, down: 0 } };
    expect(trustRows(code, { hideFeedback: true }).map(row => row.key)).not.toContain('feedback');
    expect(trustRows(code).map(row => row.key)).toContain('feedback');
  });

  it('un signalement se dit sans nombre ni motif', () => {
    const report = trustRows({ ...base, trust: { reportedAt: '2026-04-04T08:00:00Z' } }).find(row => row.key === 'report');
    expect(report?.text).toBe('Plusieurs visiteurs l’ont signalé récemment (le plus récent le 4 avril 2026) ; Merkod doit encore l’examiner');
  });

  it('ne promet jamais que le code marche', () => {
    const everything = trustRows({
      ...base, lastTestedAt: '2026-04-01T08:00:00Z', paymentTestedAt: '2026-04-02T08:00:00Z', feedback: { up: 2, down: 1 },
      trust: { handVerifiedAt: '2026-04-01T08:00:00Z', sourceCheckedAt: '2026-04-03T08:00:00Z', sourceCheckedWithAi: true, reportedAt: '2026-04-04T08:00:00Z' },
    } satisfies Partial<Code> & typeof base);
    const text = [TRUST_SUMMARY, TRUST_NOTE, ...everything.flatMap(row => [row.label, row.text])].join(' ');
    expect(text).not.toMatch(/garanti|fiable|100 ?%|certifi|sûr/i);
  });
});

describe('buildTrustFacts', () => {
  const check = (codeId: string, at: string, aiAt: string | null) => ({ kind: 'check', code_id: codeId, at: new Date(at), ai_at: aiAt ? new Date(aiAt) : null });
  it('annonce l’IA seulement si la dernière analyse l’a utilisée', () => {
    const facts = buildTrustFacts([
      check('a', '2026-04-03T08:00:00Z', '2026-04-03T08:00:00Z'),
      check('b', '2026-04-03T08:00:00Z', '2026-02-01T08:00:00Z'),
      check('c', '2026-04-03T08:00:00Z', null),
    ]);
    expect(facts.get('a')).toEqual({ sourceCheckedAt: '2026-04-03T08:00:00.000Z', sourceCheckedWithAi: true });
    expect(facts.get('b')?.sourceCheckedWithAi).toBe(false);
    expect(facts.get('c')?.sourceCheckedWithAi).toBe(false);
  });

  it('fusionne analyse et signalement d’un même code, sans entrée pour les autres', () => {
    const facts = buildTrustFacts({ rows: [
      { kind: 'check', code_id: 'a', at: '2026-04-03T08:00:00Z', ai_at: null },
      { kind: 'report', code_id: 'a', at: '2026-04-04T08:00:00Z', ai_at: null },
      { kind: 'report', code_id: 'z', at: '2026-04-05T08:00:00Z', ai_at: null },
    ] });
    expect(facts.get('a')).toEqual({ sourceCheckedAt: '2026-04-03T08:00:00.000Z', sourceCheckedWithAi: false, reportedAt: '2026-04-04T08:00:00.000Z' });
    expect(facts.get('z')).toEqual({ reportedAt: '2026-04-05T08:00:00.000Z' });
    expect(facts.has('q')).toBe(false);
  });

  it('lit la date de la dernière action « vérifié »', () => {
    expect(buildTrustFacts([{ kind: 'verify', code_id: 'a', at: '2026-04-01T08:00:00Z', ai_at: null }]).get('a')).toEqual({ handVerifiedAt: '2026-04-01T08:00:00.000Z' });
  });

  it('ignore une date illisible ou un type de ligne inconnu', () => {
    expect(buildTrustFacts([{ kind: 'check', code_id: 'a', at: 'nope', ai_at: null }, { kind: 'report', code_id: 'a', at: null, ai_at: null }, { kind: 'other', code_id: 'b', at: new Date(), ai_at: null }]).size).toBe(0);
  });
});
