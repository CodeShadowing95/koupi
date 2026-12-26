'use client';
// « Signaler un problème » sur un code : un petit bouton à côté du vote qui ouvre une fenêtre (<dialog> natif : focus gardé dedans,
// Échap pour fermer) avec un motif et une note facultative. Le signalement va dans la file de l'admin (ADR-0052) ;
// un seul signalement ne retire rien. Protégé comme les autres formulaires publics (Turnstile, limite d'envois).
// La fenêtre (et donc le widget Turnstile) n'est montée qu'à l'ouverture : un coupon de plus ne charge rien de plus.
import { useEffect, useRef, useState } from 'react';
import { Turnstile, type TurnstileHandle } from '@/components/turnstile';
import { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from '@/lib/code-reports';

const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '';

/** Précision affichée sous le motif choisi : ce que le visiteur peut écrire dans la note. */
const HINTS: Record<ReportReason, string> = {
  refused_at_checkout: 'Le site a refusé le code au moment de payer.',
  expired: 'L’offre est terminée ou le code n’existe plus.',
  broken_link: 'Le lien de l’offre ou de la source ne s’ouvre pas.',
  wrong_creator: 'Ce code n’est pas celui de ce créateur.',
  wrong_conditions: 'La réduction, la durée ou les conditions affichées sont fausses.',
  other: 'Autre chose : dis-nous ce que tu as vu.',
};

export function ReportButton({ codeId, dark = false }: { codeId: string; dark?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const turnstile = useRef<TurnstileHandle>(null);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'form' | 'sending' | 'sent'>('form');
  const [reason, setReason] = useState<ReportReason>('refused_at_checkout');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [token, setToken] = useState('');

  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);

  const show = () => { setState('form'); setError(''); setToken(''); setNote(''); setOpen(true); };
  const close = () => { dialog.current?.close(); };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState('sending');
    setError('');
    try {
      const response = await fetch(`/api/codes/${codeId}/report`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason, note: note.trim() || undefined, turnstileToken: token }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setError(body.error || 'Le signalement n’a pas pu être envoyé.'); setState('form'); turnstile.current?.reset(); return; }
      setState('sent');
    } catch {
      setError('Le signalement n’a pas pu être envoyé. Vérifie ta connexion et réessaie.');
      setState('form');
      turnstile.current?.reset();
    }
  }

  const titleId = `report-title-${codeId}`;
  return (
    <>
      <button type="button" className={`k-report-btn${dark ? ' is-dark' : ''}`} onClick={show} title="Signaler un problème avec ce code" aria-haspopup="dialog">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V4m0 0h11l-2 4 2 4H5" /></svg>
        <span>Signaler un problème</span>
      </button>
      {open && (
        // Un clic dans la fenêtre ne doit rien déclencher sur le coupon qui la contient (copier, ouvrir…).
        <dialog ref={dialog} className="k-req-dialog k-report-dialog" aria-labelledby={titleId} onClose={() => setOpen(false)}
          onClick={event => { event.stopPropagation(); if (event.target === dialog.current) close(); }} onKeyDown={event => event.stopPropagation()}>
          <div className="k-req-body">
            <button type="button" className="k-req-close" aria-label="Fermer" onClick={close}>×</button>
            <h2 id={titleId}>Signaler un problème</h2>
            {state === 'sent' ? (
              <>
                <p role="status">Merci, c’est noté. Un signalement seul ne retire pas le code : on le vérifie, et plusieurs signalements de personnes différentes le font repasser « À tester ».</p>
                <button type="button" className="k-btn k-btn-ghost" onClick={close}>Fermer</button>
              </>
            ) : (
              <form onSubmit={submit}>
                <p>Qu’est-ce qui ne va pas avec ce code ?</p>
                <div className="k-field">
                  <label htmlFor={`report-reason-${codeId}`}>Le problème</label>
                  <select id={`report-reason-${codeId}`} value={reason} onChange={event => setReason(event.target.value as ReportReason)} aria-describedby={`report-hint-${codeId}`}>
                    {REPORT_REASONS.map(value => <option key={value} value={value}>{REPORT_REASON_LABELS[value]}</option>)}
                  </select>
                  <small id={`report-hint-${codeId}`}>{HINTS[reason]}</small>
                </div>
                <div className="k-field">
                  <label htmlFor={`report-note-${codeId}`}>Un détail <span className="k-req-optional">(facultatif)</span></label>
                  <textarea id={`report-note-${codeId}`} maxLength={REPORT_NOTE_MAX} value={note} onChange={event => setNote(event.target.value)} placeholder="Ex. Le site répond « code invalide » depuis hier." aria-describedby={`report-count-${codeId}`} />
                  <small id={`report-count-${codeId}`}>{note.length} / {REPORT_NOTE_MAX} caractères</small>
                </div>
                <p className="k-req-privacy">Ton signalement reste privé : il n’est jamais affiché sur le site. Un seul signalement par code et par jour.</p>
                {turnstileSiteKey && <Turnstile ref={turnstile} siteKey={turnstileSiteKey} onToken={setToken} />}
                {error && <p className="k-req-error" role="alert">{error}</p>}
                <div className="k-req-actions">
                  <button type="submit" className="k-btn k-btn-primary" disabled={state === 'sending' || (Boolean(turnstileSiteKey) && !token)}>{state === 'sending' ? 'Envoi…' : 'Envoyer le signalement'}</button>
                  <button type="button" className="k-btn k-btn-ghost" onClick={close}>Annuler</button>
                </div>
              </form>
            )}
          </div>
        </dialog>
      )}
    </>
  );
}
