// Signalements d'un code (ADR-0052) : enregistrement par un visiteur, file de l'admin, règle « À tester ».
// L'IP hachée sert à ne compter qu'un signalement par personne et par jour, jamais à l'afficher : aucune fonction d'ici ne la renvoie.
import { and, count, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { codeLogs, codeReports, codes, creators, tools } from '@/db/schema';
import { applyCodeAction } from './codes-admin';
import { REPORT_FLAG_THRESHOLD, REPORT_FLAG_WINDOW_DAYS, REPORT_REASON_LABELS, shouldFlagToTest, type CodeReportInput, type ReportReason, type ReportStatus } from './code-reports';

const DAY_MS = 24 * 60 * 60 * 1000;

export type RecordReportResult = { ok: true; flagged: boolean } | { ok: false; error: 'not_found' | 'duplicate' };

/** Le code existe-t-il et est-il visible sur le site ? On ne signale pas un code caché. */
async function publicCodeStatus(db: Db, id: string): Promise<{ status: string; archived: boolean; lastTestedAt: Date | null } | null> {
  const [row] = await db.select({ status: codes.status, lastTestedAt: codes.lastTestedAt }).from(codes)
    .where(and(eq(codes.id, id), isNull(codes.archivedAt), inArray(codes.status, ['verified', 'to_test']))).limit(1);
  return row ? { status: row.status, archived: false, lastTestedAt: row.lastTestedAt } : null;
}

/**
 * Enregistre le signalement d'un visiteur. Une même IP hachée ne signale un code qu'une fois par 24 h.
 * Si la règle « 3 personnes en 14 jours » est atteinte, le code publié passe « À tester » et le journal du code dit pourquoi.
 */
export async function recordCodeReport(db: Db, input: CodeReportInput, ipHash: string, now = new Date()): Promise<RecordReportResult> {
  const code = await publicCodeStatus(db, input.codeId);
  if (!code) return { ok: false, error: 'not_found' };
  // Une seule instruction : l'insertion n'a lieu que s'il n'existe pas déjà un signalement de cette IP sur ce code dans les 24 h.
  // Deux envois simultanés ne peuvent donc pas passer tous les deux (pas de contrôle puis d'insertion séparés).
  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const result = await db.execute(sql`insert into code_reports (code_id, reason, note, ip_hash, status, created_at)
    select ${input.codeId}::uuid, ${input.reason}, ${input.note}, ${ipHash}, 'new', ${now.toISOString()}::timestamptz
    where not exists (select 1 from code_reports where code_id = ${input.codeId}::uuid and ip_hash = ${ipHash} and created_at > ${since}::timestamptz)
    returning id`);
  const inserted = Array.isArray(result) ? result : (result as unknown as { rows: unknown[] }).rows;
  if (!inserted.length) return { ok: false, error: 'duplicate' };

  // Seuls comptent les signalements encore à traiter : écartés ou acceptés par l'admin, ils ne comptent plus.
  const recent = await db.select({ ipHash: codeReports.ipHash, createdAt: codeReports.createdAt }).from(codeReports)
    .where(and(eq(codeReports.codeId, input.codeId), eq(codeReports.status, 'new'), gte(codeReports.createdAt, new Date(now.getTime() - REPORT_FLAG_WINDOW_DAYS * DAY_MS))));
  if (!shouldFlagToTest({ code, reports: recent, now })) return { ok: true, flagged: false };

  // La condition sur le statut évite un double passage (et un double journal) si deux signalements arrivent ensemble.
  const changed = await db.update(codes).set({ status: 'to_test', updatedAt: now }).where(and(eq(codes.id, input.codeId), eq(codes.status, 'verified'), isNull(codes.archivedAt))).returning({ id: codes.id });
  if (!changed.length) return { ok: true, flagged: false };
  const people = new Set(recent.map(report => report.ipHash)).size;
  await db.insert(codeLogs).values({
    codeId: input.codeId, action: 'to_test', previousStatus: 'verified', nextStatus: 'to_test',
    note: `Signalé par ${people} adresses différentes en ${REPORT_FLAG_WINDOW_DAYS} jours : à retester. Un signalement n’est pas une preuve, et une même personne peut avoir plusieurs adresses : à vérifier avant de conclure.`,
  });
  return { ok: true, flagged: true };
}

export type AdminCodeReport = {
  id: string; reason: ReportReason; reasonLabel: string; note: string | null; status: ReportStatus; createdAt: string; handledAt: string | null;
  codeId: string; code: string | null; discount: string; codeStatus: string; archived: boolean;
  toolName: string; toolSlug: string; creatorName: string;
  /** Signalements encore à traiter sur ce même code (celui-ci compris s'il est nouveau). */
  openOnCode: number;
};

/** Tous les signalements, les plus récents d'abord. L'IP hachée n'est jamais renvoyée. */
export async function listCodeReports(db: Db): Promise<AdminCodeReport[]> {
  const rows = await db.select({
    id: codeReports.id, reason: codeReports.reason, note: codeReports.note, status: codeReports.status, createdAt: codeReports.createdAt, handledAt: codeReports.handledAt,
    codeId: codes.id, code: codes.code, discount: codes.discount, codeStatus: codes.status, archivedAt: codes.archivedAt,
    toolName: tools.name, toolSlug: tools.slug, creatorName: creators.name,
  }).from(codeReports)
    .innerJoin(codes, eq(codeReports.codeId, codes.id)).innerJoin(tools, eq(codes.toolId, tools.id)).innerJoin(creators, eq(codes.creatorId, creators.id))
    .orderBy(desc(codeReports.createdAt));
  const open = new Map<string, number>();
  for (const row of rows) if (row.status === 'new') open.set(row.codeId, (open.get(row.codeId) ?? 0) + 1);
  return rows.map(row => ({
    id: row.id, reason: row.reason, reasonLabel: REPORT_REASON_LABELS[row.reason], note: row.note, status: row.status,
    createdAt: row.createdAt.toISOString(), handledAt: row.handledAt?.toISOString() ?? null,
    codeId: row.codeId, code: row.code, discount: row.discount, codeStatus: row.codeStatus, archived: Boolean(row.archivedAt),
    toolName: row.toolName, toolSlug: row.toolSlug, creatorName: row.creatorName, openOnCode: open.get(row.codeId) ?? 0,
  }));
}

/** Signalements à traiter : le nombre du menu. */
export async function countNewReports(db: Db): Promise<number> {
  const [row] = await db.select({ n: count() }).from(codeReports).where(eq(codeReports.status, 'new'));
  return row?.n ?? 0;
}

export type ReportAction = 'accept' | 'dismiss' | 'reopen';
type Handled = { ok: true; data: { status: ReportStatus; archived: boolean } } | { ok: false; error: string };

/**
 * Traite un signalement. accept : le signalement était fondé (avec archive:true, le code est archivé et tous ses signalements
 * en attente sont acceptés d'un coup ; sinon l'admin corrige le code lui-même). dismiss : écarté, il ne compte plus pour la règle.
 * reopen : remet un signalement traité dans la file.
 */
export async function handleCodeReport(db: Db, id: string, body: Record<string, unknown>, now = new Date()): Promise<Handled> {
  const action = ['accept', 'dismiss', 'reopen'].find(value => value === body.action) as ReportAction | undefined;
  if (!action) return { ok: false, error: 'Action inconnue.' };
  const [report] = await db.select({ id: codeReports.id, codeId: codeReports.codeId, reason: codeReports.reason }).from(codeReports).where(eq(codeReports.id, id)).limit(1);
  if (!report) return { ok: false, error: 'Signalement introuvable.' };
  if (action === 'reopen') {
    await db.update(codeReports).set({ status: 'new', handledAt: null }).where(eq(codeReports.id, id));
    return { ok: true, data: { status: 'new', archived: false } };
  }
  if (action === 'dismiss') {
    await db.update(codeReports).set({ status: 'dismissed', handledAt: now }).where(eq(codeReports.id, id));
    return { ok: true, data: { status: 'dismissed', archived: false } };
  }
  const archive = body.archive === true;
  if (archive) {
    const archived = await applyCodeAction(db, report.codeId, 'archive', `Archivé après signalement : ${REPORT_REASON_LABELS[report.reason].toLowerCase()}.`);
    if (!archived.ok) return { ok: false, error: archived.error };
    await db.update(codeReports).set({ status: 'accepted', handledAt: now }).where(and(eq(codeReports.codeId, report.codeId), eq(codeReports.status, 'new')));
  }
  await db.update(codeReports).set({ status: 'accepted', handledAt: now }).where(eq(codeReports.id, id));
  return { ok: true, data: { status: 'accepted', archived: archive } };
}
