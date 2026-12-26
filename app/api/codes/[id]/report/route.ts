import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { clientIp } from '@/lib/client';
import { normalizeReportIp } from '@/lib/report-ip';
import { hashIp } from '@/lib/submissions';
import { parseCodeReport } from '@/lib/code-reports';
import { recordCodeReport } from '@/lib/code-reports-db';
import { revalidateCatalog } from '@/lib/catalog-server';
import { readJsonBody } from '@/lib/http';
import { publicSalt } from '@/lib/public-salt';
import { consumeRateLimit, pruneRateLimits, REPORT_RULE } from '@/lib/rate-limit';
import { verifyTurnstile } from '@/lib/turnstile';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Signalement d'un code par un visiteur : { reason, note?, turnstileToken }. Une seule fois par code et par jour depuis une même IP (hachée),
// Turnstile comme les autres formulaires publics. Le signalement va dans la file de l'admin ; il ne retire jamais un code à lui seul.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: 'Code invalide.' }, { status: 400 });
  const salt = publicSalt();
  // En production, la vérification anti-robot est obligatoire. En local sans clé, elle est sautée.
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY || '';
  if (!salt || (!turnstileSecret && process.env.NODE_ENV === 'production')) {
    console.error('code reports disabled: HASH_SALT or TURNSTILE_SECRET_KEY missing');
    return NextResponse.json({ error: 'Les signalements sont momentanément indisponibles.' }, { status: 503 });
  }
  try {
    const body = await readJsonBody(request, 4_000);
    if (!body.ok) return NextResponse.json({ error: 'Requête invalide.' }, { status: body.status });
    const parsed = parseCodeReport({ codeId: id, reason: body.data.reason, note: body.data.note });
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const token = typeof body.data.turnstileToken === 'string' ? body.data.turnstileToken.slice(0, 4096) : '';
    if (turnstileSecret && !(await verifyTurnstile(token, turnstileSecret, clientIp(request)))) {
      return NextResponse.json({ error: 'La vérification anti-robot a échoué. Recharge la page et réessaie.' }, { status: 400 });
    }
    const db = getDb();
    // Adresse normalisée (IPv6 en /64, IPv4 mappée ramenée à l'IPv4) : une même personne ne change pas d'identité en changeant d'écriture.
    const ipHash = hashIp(normalizeReportIp(clientIp(request)), salt);
    const burst = await consumeRateLimit(db, `report:${ipHash}`, REPORT_RULE);
    if (!burst.allowed) return NextResponse.json({ error: 'Tu as déjà fait plusieurs signalements. Réessaie plus tard.' }, { status: 429, headers: { 'Retry-After': String(burst.retryAfterSeconds) } });
    const result = await recordCodeReport(db, parsed.value, ipHash);
    if (!result.ok) {
      return result.error === 'not_found'
        ? NextResponse.json({ error: 'Code introuvable.' }, { status: 404 })
        : NextResponse.json({ error: 'Tu as déjà signalé ce code aujourd’hui. Merci !' }, { status: 409 });
    }
    // Un code passé « À tester » change d'étiquette sur le site : on rafraîchit le catalogue en cache.
    if (result.flagged) revalidateCatalog();
    if (Math.random() < 0.02) await pruneRateLimits(db).catch(error => console.error('rate limit prune failed', error));
    // La réponse ne dit jamais si la règle s'est déclenchée : le visiteur n'a pas à savoir combien de signalements comptent.
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('code report failed', error);
    return NextResponse.json({ error: 'Le signalement n’a pas pu être enregistré.' }, { status: 500 });
  }
}
