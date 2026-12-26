// Accès au kit de saison d'un créateur : réservé aux pages revendiquées (voir kitAllowed dans season-kit.ts).
import { eq } from 'drizzle-orm';
import type { Db } from '@/db';
import { creatorAccounts, creators } from '@/db/schema';
import { kitAllowed } from './season-kit';

/** Vrai si la page du créateur (son adresse) est revendiquée : un de ses comptes est prouvé par la bio. */
export async function kitUnlocked(db: Db, slug: string): Promise<boolean> {
  const rows = await db.select({ claimStatus: creatorAccounts.claimStatus }).from(creators)
    .innerJoin(creatorAccounts, eq(creatorAccounts.creatorId, creators.id)).where(eq(creators.slug, slug));
  return kitAllowed(rows);
}
