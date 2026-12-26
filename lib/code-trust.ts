// « Pourquoi on y croit » : le volet dépliable d'un code, construit uniquement avec ce que Merkod a en base.
// Une information inconnue n'a pas de ligne (le silence ne veut jamais dire « tout va bien »), et aucune ligne ne
// promet que le code marchera : copier ou cliquer ne prouve rien, seuls comptent les retours explicites des visiteurs.
// Seuls des faits dérivés et sûrs viennent de la base (voir CodeTrust) : jamais les notes du journal, les textes
// des analyses, l'IP hachée, le coût de l'IA ni un identifiant de compte admin.
import type { Code } from './data';
import { conditionLabels } from './code-conditions';
import { FEEDBACK_DAYS, feedbackSentence } from './recent-feedback';

/**
 * Faits dérivés sur un code, gardés dans le catalogue (une requête groupée par chargement, loadCatalog).
 * handVerifiedAt : dernière action « vérifié » d'un admin dans le journal (pas lastTestedAt, que « rejeté » écrit aussi).
 * sourceCheckedAt : date de la dernière analyse automatique enregistrée ; sourceCheckedWithAi : l'IA y a produit une extraction.
 * reportedAt : seulement quand la règle de signalement a joué (code « à tester », 3 adresses différentes en 14 jours) : date du plus récent, sans nombre ni motif.
 */
export type CodeTrust = { handVerifiedAt?: string; sourceCheckedAt?: string; sourceCheckedWithAi?: boolean; reportedAt?: string };

export type TrustRow = { key: 'source' | 'added' | 'tested' | 'payment' | 'check' | 'feedback' | 'report' | 'conditions'; label: string; text: string; href?: string };

type TrustInput = Pick<Code, 'status' | 'creator' | 'foundByMerkod' | 'source' | 'sourceTitle' | 'createdAt' | 'lastTestedAt' | 'paymentTestedAt' | 'feedback' | 'conditions' | 'trust'>;

/** Jour en toutes lettres, à Paris (« 3 mars 2026 »), vide pour une date illisible. */
export function frenchDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const text = date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  return text.replace(/^1 /, '1er ');
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Les lignes du volet, dans l'ordre : source, ajout, vérifications, retours, signalement, conditions. Une info inconnue n'a pas de ligne. */
export function trustRows(code: TrustInput, options: { hideFeedback?: boolean } = {}): TrustRow[] {
  const rows: TrustRow[] = [];
  const title = code.sourceTitle.trim();
  const giver = code.foundByMerkod ? 'Trouvé par Merkod' : `Donné par ${code.creator}`;
  rows.push({ key: 'source', label: 'Source', text: title ? `${giver}, dans « ${clip(title, 90)} »` : giver, href: /^https?:\/\//i.test(code.source) ? code.source : undefined });

  const added = frenchDay(code.createdAt);
  if (added) rows.push({ key: 'added', label: 'Ajouté à Merkod', text: `le ${added}` });

  // Un code « à tester » n'a pas (ou plus) de vérification en cours : on le dit, avec la date du dernier test s'il y en a un.
  const tested = frenchDay(code.lastTestedAt);
  const byHand = frenchDay(code.trust?.handVerifiedAt);
  if (code.status === 'verified') {
    if (byHand) rows.push({ key: 'tested', label: 'Contrôle', text: `Source vérifiée à la main par Merkod le ${byHand}` });
    const paid = frenchDay(code.paymentTestedAt);
    if (paid) rows.push({ key: 'payment', label: 'Test au paiement', text: `Essayé jusqu’au paiement le ${paid}, la réduction s’appliquait ce jour-là` });
  } else if (code.status === 'to_test') {
    rows.push({ key: 'tested', label: 'Contrôle', text: tested ? `À retester : le dernier test de Merkod date du ${tested}` : 'Pas encore vérifié par Merkod' });
  }

  const checked = frenchDay(code.trust?.sourceCheckedAt);
  if (checked) rows.push({ key: 'check', label: 'Analyse automatique', text: code.trust?.sourceCheckedWithAi ? `Dernière analyse le ${checked}, avec l’aide de l’IA` : `Dernière analyse automatique le ${checked}` });

  const feedback = feedbackSentence(code.feedback);
  if (feedback && !options.hideFeedback) rows.push({ key: 'feedback', label: `Retours (${FEEDBACK_DAYS} jours)`, text: feedback });

  const reported = frenchDay(code.trust?.reportedAt);
  if (reported) rows.push({ key: 'report', label: 'Signalement', text: `Plusieurs visiteurs l’ont signalé récemment (le plus récent le ${reported}) ; Merkod doit encore l’examiner` });

  const conditions = conditionLabels(code);
  if (conditions.length) rows.push({ key: 'conditions', label: 'Conditions connues', text: conditions.join(' · ') });
  return rows;
}

/** Intitulé du volet : Merkod dit ce qu'il sait, il ne promet rien. */
export const TRUST_SUMMARY = 'Voici ce que Merkod sait de ce code';
export const TRUST_NOTE = 'Ces lignes disent ce que Merkod a vu, pas ce qui arrivera à ton achat : une offre peut changer ou s’arrêter sans prévenir.';

type TrustLine = { kind: string; code_id: string; at: Date | string | null; ai_at: Date | string | null };
/** Résultat brut de la requête groupée du catalogue : un tableau (PGlite) ou { rows } (Neon). */
export type TrustQueryResult = TrustLine[] | { rows: TrustLine[] };

const time = (value: Date | string | null) => (value === null ? Number.NaN : new Date(value).getTime());
const iso = (value: Date | string) => new Date(value).toISOString();

/**
 * Regroupe, par code, les lignes de la requête groupée du catalogue (« check » : dernière analyse de la source,
 * « report » : dernier signalement à traiter). L'IA est annoncée seulement si la DERNIÈRE analyse l'a utilisée.
 * Un code sans fait n'a pas d'entrée.
 */
export function buildTrustFacts(result: TrustQueryResult): Map<string, CodeTrust> {
  const lines = Array.isArray(result) ? result : result.rows;
  const facts = new Map<string, CodeTrust>();
  for (const line of lines) {
    if (!Number.isFinite(time(line.at))) continue;
    const at = line.at as Date | string;
    if (line.kind === 'check') {
      const aiHelped = line.ai_at !== null && time(line.ai_at) === time(at);
      facts.set(line.code_id, { ...facts.get(line.code_id), sourceCheckedAt: iso(at), sourceCheckedWithAi: aiHelped });
    } else if (line.kind === 'verify') {
      facts.set(line.code_id, { ...facts.get(line.code_id), handVerifiedAt: iso(at) });
    } else if (line.kind === 'report') {
      facts.set(line.code_id, { ...facts.get(line.code_id), reportedAt: iso(at) });
    }
  }
  return facts;
}
