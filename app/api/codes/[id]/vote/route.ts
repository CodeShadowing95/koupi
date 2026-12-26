import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { recordVote } from '@/lib/audience';
import { revalidateCatalog } from '@/lib/catalog-server';
import { clientHash } from '@/lib/client';
import { readJsonBody } from '@/lib/http';
import { publicSalt } from '@/lib/public-salt';
import { consumeRateLimit, pruneRateLimits, VOTE_PER_CODE_RULE, VOTE_RULE } from '@/lib/rate-limit';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Vote d'un visiteur sur un code : { worked: true | false }. Une seule fois par code et par jour depuis une même IP (hachée).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  if (!uuidPattern.test(rawId)) return NextResponse.json({ error: 'Code invalide.' }, { status: 400 });
  // Forme canonique (minuscules) avant le limiteur et les compteurs : une variante en majuscules ne doit ni contourner « un vote par code » ni fausser la clé.
  const id = rawId.toLowerCase();
  const salt = publicSalt();
  if (!salt) return NextResponse.json({ error: 'Les votes sont momentanément indisponibles.' }, { status: 503 });
  try {
    const parsed = await readJsonBody(request, 200);
    if (!parsed.ok || typeof parsed.data.worked !== 'boolean') return NextResponse.json({ error: 'Vote invalide.' }, { status: 400 });
    const db = getDb();
    const ipHash = clientHash(request, salt);
    const burst = await consumeRateLimit(db, `vote:${ipHash}`, VOTE_RULE);
    if (!burst.allowed) return NextResponse.json({ error: 'Trop de votes. Réessaie plus tard.' }, { status: 429, headers: { 'Retry-After': String(burst.retryAfterSeconds) } });
    const once = await consumeRateLimit(db, `vote:${ipHash}:${id}`, VOTE_PER_CODE_RULE);
    if (!once.allowed) return NextResponse.json({ error: 'Tu as déjà voté pour ce code aujourd’hui. Merci !' }, { status: 409 });
    const votes = await recordVote(db, id, parsed.data.worked);
    if (!votes) return NextResponse.json({ error: 'Code introuvable.' }, { status: 404 });
    // Le site lit les retours des 30 derniers jours dans le catalogue en cache : on le vide pour que le vote s'y voie tout de suite (ADR-0051).
    revalidateCatalog();
    if (Math.random() < 0.02) await pruneRateLimits(db).catch(error => console.error('rate limit prune failed', error));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('vote failed', error);
    return NextResponse.json({ error: 'Le vote n’a pas pu être enregistré.' }, { status: 500 });
  }
}
