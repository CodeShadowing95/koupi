import { describe, expect, it } from 'vitest';
import { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_STATUSES, parseCodeReport } from './code-reports';

const id = '7f9c24e8-3b1a-4c55-9a77-0d2f6b1e8a10';

describe('parseCodeReport', () => {
  it('accepte un signalement sans note', () => {
    expect(parseCodeReport({ codeId: id, reason: 'expired' })).toEqual({ ok: true, value: { codeId: id, reason: 'expired', note: null } });
  });

  it('nettoie la note et la vide si elle est blanche', () => {
    expect(parseCodeReport({ codeId: id, reason: 'other', note: '  Le code est refusé  ' })).toEqual({ ok: true, value: { codeId: id, reason: 'other', note: 'Le code est refusé' } });
    expect(parseCodeReport({ codeId: id, reason: 'other', note: '   ' })).toEqual({ ok: true, value: { codeId: id, reason: 'other', note: null } });
  });

  it('refuse une note de plus de 500 caractères', () => {
    expect(parseCodeReport({ codeId: id, reason: 'other', note: 'a'.repeat(REPORT_NOTE_MAX + 1) }).ok).toBe(false);
    expect(parseCodeReport({ codeId: id, reason: 'other', note: 'a'.repeat(REPORT_NOTE_MAX) }).ok).toBe(true);
  });

  it('refuse un motif inconnu ou un identifiant qui n’est pas un uuid', () => {
    expect(parseCodeReport({ codeId: id, reason: 'spam' }).ok).toBe(false);
    expect(parseCodeReport({ codeId: 'abc', reason: 'expired' }).ok).toBe(false);
    expect(parseCodeReport({ reason: 'expired' }).ok).toBe(false);
    expect(parseCodeReport(null).ok).toBe(false);
  });

  it('ignore tout champ inattendu (l’IP et le statut ne viennent jamais du visiteur)', () => {
    const result = parseCodeReport({ codeId: id, reason: 'broken_link', status: 'accepted', ipHash: 'x' });
    expect(result).toEqual({ ok: true, value: { codeId: id, reason: 'broken_link', note: null } });
  });

  it('expose les motifs et statuts attendus', () => {
    expect([...REPORT_REASONS]).toEqual(['refused_at_checkout', 'expired', 'broken_link', 'wrong_creator', 'wrong_conditions', 'other']);
    expect([...REPORT_STATUSES]).toEqual(['new', 'accepted', 'dismissed']);
  });
});
