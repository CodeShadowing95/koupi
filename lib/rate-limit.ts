import { lt, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { rateLimits } from '@/db/schema';

export type RateLimitRule = { limit: number; windowSeconds: number };
export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

// 5 essais de connexion admin par IP et par quart d'heure, 5 propositions par IP et par heure.
export const LOGIN_RULE: RateLimitRule = { limit: 5, windowSeconds: 15 * 60 };
export const SUBMISSION_RULE: RateLimitRule = { limit: 5, windowSeconds: 60 * 60 };
/** Lecture d'une vidéo pour pré-remplir le bon : 1 unité de quota YouTube chacune, 20 par heure et par visiteur. */
export const PREFILL_RULE: RateLimitRule = { limit: 20, windowSeconds: 60 * 60 };
// Revendications et signalements d'une page créateur : 5 par IP et par heure.
export const CREATOR_REQUEST_RULE: RateLimitRule = { limit: 5, windowSeconds: 60 * 60 };
/** Avis des visiteurs (page « Ton avis ») : 5 par heure et par adresse. */
export const FEEDBACK_RULE: RateLimitRule = { limit: 5, windowSeconds: 60 * 60 };
// Liens de connexion des créateurs : 5 demandes par heure et par IP, 3 par heure et par adresse e-mail.
export const CREATOR_SIGN_IN_RULE: RateLimitRule = { limit: 5, windowSeconds: 60 * 60 };
export const CREATOR_SIGN_IN_EMAIL_RULE: RateLimitRule = { limit: 3, windowSeconds: 60 * 60 };
// Preuve par la bio en libre-service : chaque lecture de bio coûte une unité du quota YouTube.
export const CREATOR_PROOF_RULE: RateLimitRule = { limit: 20, windowSeconds: 60 * 60 };
// Un vote par code et par IP sur 24 h, 30 votes par IP et par heure, 120 mesures d'audience par IP et par heure.
export const VOTE_PER_CODE_RULE: RateLimitRule = { limit: 1, windowSeconds: 24 * 60 * 60 };
export const VOTE_RULE: RateLimitRule = { limit: 30, windowSeconds: 60 * 60 };
/** Signalements d'un code : 10 par IP et par heure (en plus d'un seul par code et par jour, gardé en base). */
export const REPORT_RULE: RateLimitRule = { limit: 10, windowSeconds: 60 * 60 };
export const EVENT_RULE: RateLimitRule = { limit: 120, windowSeconds: 60 * 60 };
/** Vitesse ressentie : jusqu'à 5 mesures par page vue, soit une soixantaine de pages par heure. */
export const VITALS_RULE: RateLimitRule = { limit: 300, windowSeconds: 60 * 60 };
/** API publique v1 (lecture) : 60 requêtes par IP et par minute. Les réponses en cache du CDN n'y passent pas. */
export const API_RULE: RateLimitRule = { limit: 60, windowSeconds: 60 };
/** Serveur MCP (lecture, ADR-0054) : 60 requêtes par IP et par minute, compteur séparé de celui de l'API. */
export const MCP_RULE: RateLimitRule = { limit: 60, windowSeconds: 60 };

// Compte un essai pour cette clé, en une seule requête atomique (pas de course entre deux requêtes simultanées).
// La fenêtre est fixe : elle s'ouvre au premier essai et dure windowSeconds.
export async function consumeRateLimit(db: Db, key: string, rule: RateLimitRule, now = new Date()): Promise<RateLimitResult> {
  const windowStartLimit = new Date(now.getTime() - rule.windowSeconds * 1000);
  const expired = sql`${rateLimits.windowStart} <= ${windowStartLimit.toISOString()}::timestamptz`;
  const [row] = await db.insert(rateLimits)
    .values({ key, count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        windowStart: sql`case when ${expired} then ${now.toISOString()}::timestamptz else ${rateLimits.windowStart} end`,
      },
    })
    .returning({ count: rateLimits.count, windowStart: rateLimits.windowStart });

  if (row.count <= rule.limit) return { allowed: true, retryAfterSeconds: 0 };
  const resetAt = row.windowStart.getTime() + rule.windowSeconds * 1000;
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now.getTime()) / 1000)) };
}

// Supprime les compteurs de plus d'un jour, pour que la table reste petite.
export async function pruneRateLimits(db: Db, now = new Date()): Promise<void> {
  await db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now.getTime() - 24 * 60 * 60 * 1000)));
}
