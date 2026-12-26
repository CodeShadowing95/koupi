import { describe, expect, it } from 'vitest';
import { REPORT_FLAG_THRESHOLD, REPORT_FLAG_WINDOW_DAYS, REPORT_NOTE_MAX, REPORT_REASONS, REPORT_STATUSES, parseCodeReport, shouldFlagToTest } from './code-reports';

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

describe('shouldFlagToTest', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const report = (ipHash: string, days = 1) => ({ ipHash, createdAt: daysAgo(days) });
  const verified = { status: 'verified', archived: false } as const;

  it('un seul signalement ne change rien, ni deux', () => {
    expect(shouldFlagToTest({ code: verified, reports: [report('a')], now })).toBe(false);
    expect(shouldFlagToTest({ code: verified, reports: [report('a'), report('b')], now })).toBe(false);
  });

  it('trois personnes différentes en 14 jours font passer le code à tester', () => {
    expect(shouldFlagToTest({ code: verified, reports: [report('a'), report('b'), report('c')], now })).toBe(true);
    expect(REPORT_FLAG_THRESHOLD).toBe(3);
    expect(REPORT_FLAG_WINDOW_DAYS).toBe(14);
  });

  it('les signalements d’une même IP ne comptent qu’une fois', () => {
    expect(shouldFlagToTest({ code: verified, reports: [report('a'), report('a'), report('a'), report('b')], now })).toBe(false);
  });

  it('14 jours exactement comptent, un instant de plus ne compte plus', () => {
    expect(shouldFlagToTest({ code: verified, reports: [report('a', 14), report('b'), report('c')], now })).toBe(true);
    const justOutside = { ipHash: 'a', createdAt: new Date(daysAgo(14).getTime() - 1) };
    expect(shouldFlagToTest({ code: verified, reports: [justOutside, report('b'), report('c')], now })).toBe(false);
  });

  it('ignore les signalements antérieurs au dernier test du code (bornes strictes)', () => {
    const reports = [report('a', 3), report('b', 2), report('c', 1)];
    expect(shouldFlagToTest({ code: { ...verified, lastTestedAt: null }, reports, now })).toBe(true);
    expect(shouldFlagToTest({ code: { ...verified, lastTestedAt: daysAgo(4) }, reports, now })).toBe(true);
    expect(shouldFlagToTest({ code: { ...verified, lastTestedAt: daysAgo(2.5) }, reports, now })).toBe(false);
    expect(shouldFlagToTest({ code: { ...verified, lastTestedAt: daysAgo(3) }, reports, now })).toBe(false);
  });

  it('ne fait rien si le code est déjà à tester, pas publié ou archivé', () => {
    const reports = [report('a'), report('b'), report('c')];
    expect(shouldFlagToTest({ code: { status: 'to_test', archived: false }, reports, now })).toBe(false);
    expect(shouldFlagToTest({ code: { status: 'pending', archived: false }, reports, now })).toBe(false);
    expect(shouldFlagToTest({ code: { status: 'rejected', archived: false }, reports, now })).toBe(false);
    expect(shouldFlagToTest({ code: { status: 'verified', archived: true }, reports, now })).toBe(false);
  });
});
