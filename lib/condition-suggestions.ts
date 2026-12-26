// Suggestions de conditions pour l'éditeur de code : lues dans la dernière vérification IA de chaque code (verification_checks.extracted).
// Lecture seule : rien n'est écrit ici, l'admin accepte (ou non) d'un clic dans le formulaire.
import { desc, isNotNull } from 'drizzle-orm';
import type { Db } from '@/db';
import { verificationChecks } from '@/db/schema';
import { hasSuggestion, suggestConditions, type ConditionSuggestion } from './code-conditions';

/** Une suggestion par code qui en a une, d'après sa dernière vérification qui a lu quelque chose. */
export async function loadConditionSuggestions(db: Db, codes: { id: string; code: string }[]): Promise<Record<string, ConditionSuggestion>> {
  if (codes.length === 0) return {};
  const rows = await db.selectDistinctOn([verificationChecks.codeId], { codeId: verificationChecks.codeId, extracted: verificationChecks.extracted })
    .from(verificationChecks).where(isNotNull(verificationChecks.extracted)).orderBy(verificationChecks.codeId, desc(verificationChecks.createdAt));
  const codeOf = new Map(codes.map(item => [item.id, item.code]));
  const result: Record<string, ConditionSuggestion> = {};
  for (const row of rows) {
    const code = row.codeId ? codeOf.get(row.codeId) : undefined;
    if (code === undefined) continue;
    const suggestion = suggestConditions(row.extracted, code);
    if (hasSuggestion(suggestion)) result[row.codeId!] = suggestion;
  }
  return result;
}
