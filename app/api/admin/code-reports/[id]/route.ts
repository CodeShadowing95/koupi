import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { isAdminRequest, UUID_PATTERN } from '@/lib/admin-guard';
import { revalidateCatalog } from '@/lib/catalog-server';
import { handleCodeReport } from '@/lib/code-reports-db';
import { readJsonBody } from '@/lib/http';

// Traiter un signalement : { action: 'accept' | 'dismiss' | 'reopen', archive?: boolean }.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: 'Signalement invalide.' }, { status: 400 });
  try {
    const parsed = await readJsonBody(request, 1_000);
    if (!parsed.ok) return NextResponse.json({ error: 'Requête invalide.' }, { status: parsed.status });
    const result = await handleCodeReport(getDb(), id, parsed.data);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.error === 'Signalement introuvable.' ? 404 : 400 });
    // La ligne « Signalement » du volet public dépend du statut des signalements : tout traitement vide le cache du catalogue.
    revalidateCatalog();
    return NextResponse.json({ ok: true, ...result.data });
  } catch (error) {
    console.error('code report update failed', error);
    return NextResponse.json({ error: 'Impossible d’enregistrer ce changement.' }, { status: 500 });
  }
}
