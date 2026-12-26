// Retours des visiteurs sur un code, datés : « A marché pour 3 personnes ces 30 derniers jours ».
// Le site n'affiche ni pourcentage ni total depuis toujours : seulement ce que les visiteurs ont dit récemment.
// Les compteurs viennent de daily_counters (mesures vote_up et vote_down, clé = id du code), en jours UTC.
// Les votes donnés avant la mise en ligne de ces compteurs n'y sont pas : aucun historique n'est reconstitué.

export const FEEDBACK_DAYS = 30;
const DAY = 86_400_000;

export type RecentFeedback = { up: number; down: number };

/** Premier jour (UTC, « AAAA-MM-JJ ») compté : aujourd'hui et les 29 jours d'avant, soit 30 jours glissants. */
export function feedbackSinceDay(now: Date): string {
  return new Date(now.getTime() - (FEEDBACK_DAYS - 1) * DAY).toISOString().slice(0, 10);
}

type CounterRow = { metric: string; key: string; count: number };

/** Additionne les compteurs de vote par code. Un code sans aucun retour n'a pas d'entrée. */
export function aggregateFeedback(rows: CounterRow[]): Map<string, RecentFeedback> {
  const byCode = new Map<string, RecentFeedback>();
  for (const row of rows) {
    if (row.metric !== 'vote_up' && row.metric !== 'vote_down') continue;
    if (!Number.isFinite(row.count) || row.count <= 0) continue;
    const current = byCode.get(row.key) ?? { up: 0, down: 0 };
    if (row.metric === 'vote_up') current.up += row.count; else current.down += row.count;
    byCode.set(row.key, current);
  }
  return byCode;
}

function count(value: number | undefined): number {
  return value && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Une phrase par sens (« ça a marché » d'abord), vide s'il n'y a aucun retour récent. */
export function feedbackPhrases(feedback: Partial<RecentFeedback> | undefined): string[] {
  const up = count(feedback?.up);
  const down = count(feedback?.down);
  const phrases: string[] = [];
  if (up > 0) phrases.push(`A marché pour ${up} ${up > 1 ? 'personnes' : 'personne'} ces ${FEEDBACK_DAYS} derniers jours`);
  if (down > 0) phrases.push(down > 1 ? `${down} personnes disent qu’il ne marche plus ce mois-ci` : '1 personne dit qu’il ne marche plus ce mois-ci');
  return phrases;
}

/** Les phrases mises bout à bout, ou null s'il n'y a rien à dire. */
export function feedbackSentence(feedback: Partial<RecentFeedback> | undefined): string | null {
  const phrases = feedbackPhrases(feedback);
  return phrases.length ? phrases.join(' · ') : null;
}

/** Somme des retours de plusieurs codes (page créateur, par exemple). */
export function sumFeedback(items: (Partial<RecentFeedback> | undefined)[]): RecentFeedback {
  return items.reduce<RecentFeedback>((sum, item) => ({ up: sum.up + count(item?.up), down: sum.down + count(item?.down) }), { up: 0, down: 0 });
}
