// Signalements d'un code par les visiteurs (ADR-0052). L'IP hachée et le statut ne viennent jamais du visiteur :
// le serveur les ajoute. Sans base ni réseau.

export const REPORT_REASONS = ['refused_at_checkout', 'expired', 'broken_link', 'wrong_creator', 'wrong_conditions', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ['new', 'accepted', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_NOTE_MAX = 500;

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  refused_at_checkout: 'Refusé au paiement',
  expired: 'Code expiré',
  broken_link: 'Lien cassé',
  wrong_creator: 'Mauvais créateur',
  wrong_conditions: 'Conditions inexactes',
  other: 'Autre problème',
};

export type CodeReportInput = { codeId: string; reason: ReportReason; note: string | null };
export type ReportResult = { ok: true; value: CodeReportInput } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isReportReason = (value: unknown): value is ReportReason => typeof value === 'string' && (REPORT_REASONS as readonly string[]).includes(value);

/** Valide un signalement envoyé par un visiteur. Les champs inattendus sont ignorés. */
export function parseCodeReport(input: unknown): ReportResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, error: 'Signalement invalide.' };
  const raw = input as Record<string, unknown>;
  if (typeof raw.codeId !== 'string' || !UUID.test(raw.codeId)) return { ok: false, error: 'Code introuvable.' };
  if (!isReportReason(raw.reason)) return { ok: false, error: 'Motif inconnu.' };
  let note: string | null = null;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== 'string') return { ok: false, error: 'Note invalide.' };
    const text = raw.note.trim();
    if (text.length > REPORT_NOTE_MAX) return { ok: false, error: `Note : ${REPORT_NOTE_MAX} caractères au plus.` };
    note = text === '' ? null : text;
  }
  return { ok: true, value: { codeId: raw.codeId, reason: raw.reason, note } };
}
