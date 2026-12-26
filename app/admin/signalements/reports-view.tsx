'use client';
// File des signalements de codes (ADR-0052) : ce que les visiteurs disent d'un code qui ne va pas. Un signalement n'est pas une preuve :
// tu l'ouvres, tu essaies le code, puis tu l'acceptes (en archivant le code, ou après l'avoir corrigé) ou tu l'écartes.
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason, type ReportStatus } from '@/lib/code-reports';
import type { AdminCodeReport } from '@/lib/code-reports-db';
import { matchesSearch } from '@/lib/admin-search';
import { parisDate } from '@/lib/paris-date';
import { ViewToggle, useAdminView } from '@/components/admin-view-toggle';
import { Pagination, usePagination } from '@/components/admin-pagination';
import { AdminSelect } from '@/components/admin-select';
import { SortControl, SortHeader, useAdminSort, type SortField } from '@/components/admin-sort';
import { CopyCode, StatusDot, type Tone } from '@/components/admin-card';
import { AdminDrawer, DetailList, openOnClick } from '@/components/admin-drawer';
import { InfoTip } from '@/components/admin-info-tip';
import { RefreshButton } from '@/components/admin-refresh-button';
import { sendJson } from '@/components/admin-form-dialog';

type Filter = ReportStatus | 'all';
const TABS: { value: Filter; label: string }[] = [{ value: 'new', label: 'À traiter' }, { value: 'accepted', label: 'Acceptés' }, { value: 'dismissed', label: 'Écartés' }, { value: 'all', label: 'Tous' }];
const STATUS_NAME: Record<ReportStatus, string> = { new: 'À traiter', accepted: 'Accepté', dismissed: 'Écarté' };
const STATUS_TONE: Record<ReportStatus, Tone> = { new: 'warn', accepted: 'ok', dismissed: 'muted' };
const label = (item: AdminCodeReport) => item.code ?? 'offre par lien';
const dateShort = (iso: string) => parisDate(iso, { day: '2-digit', month: '2-digit', year: 'numeric' });

const sortFields: SortField<AdminCodeReport>[] = [
  { key: 'date', label: 'Date du signalement', value: item => item.createdAt },
  { key: 'reason', label: 'Motif', value: item => item.reasonLabel, text: true },
  { key: 'code', label: 'Code', value: item => label(item), text: true },
  { key: 'tool', label: 'Outil', value: item => item.toolName, text: true },
  { key: 'creator', label: 'Créateur', value: item => item.creatorName, text: true },
];

export function ReportsView({ items }: { items: AdminCodeReport[] }) {
  const router = useRouter();
  const [view, setView] = useAdminView();
  const [status, setStatus] = useState<Filter>('new');
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find(item => item.id === selectedId) ?? null;

  const ofReason = useMemo(() => items.filter(item => !reason || item.reason === reason), [items, reason]);
  const countOf = (value: Filter) => ofReason.filter(item => value === 'all' || item.status === value).length;
  const filtered = ofReason.filter(item => (status === 'all' || item.status === status)
    && matchesSearch([item.code, item.toolName, item.creatorName, item.reasonLabel, item.note], query));
  const sort = useAdminSort(filtered, sortFields, 'tool');
  const { current, goTo, topRef, size, changeSize } = usePagination(sort.items, `${status}|${reason}|${query}|${sort.resetKey}`);

  async function act(item: AdminCodeReport, action: 'accept' | 'dismiss' | 'reopen', archive = false) {
    setBusy(item.id);
    setError('');
    const failed = await sendJson(`/api/admin/code-reports/${item.id}`, 'PATCH', { action, archive });
    setBusy(null);
    if (failed) setError(failed); else router.refresh();
  }

  const buttons = (item: AdminCodeReport) => item.status === 'new' ? (
    <>
      <a className="adm-btn" href={`/admin/codes?q=${encodeURIComponent(item.code ?? item.toolName)}`}>Voir le code</a>
      <button type="button" className="adm-btn adm-btn-pri" disabled={busy === item.id || item.archived} onClick={() => act(item, 'accept', true)}>Accepter et archiver</button>
      <button type="button" className="adm-btn" disabled={busy === item.id} onClick={() => act(item, 'accept')}>Accepter</button>
      <button type="button" className="adm-btn" disabled={busy === item.id} onClick={() => act(item, 'dismiss')}>Écarter</button>
    </>
  ) : <button type="button" className="adm-btn" disabled={busy === item.id} onClick={() => act(item, 'reopen')}>Remettre à traiter</button>;

  return (
    <main className="adm-page">
      <div className="container">
        <div className="adm-head">
          <div>
            <span className="eyebrow">Catalogue</span>
            <h1>Signalements <InfoTip id="reports-tip" label="Comment lire un signalement">Un signalement dit ce qu’un visiteur a vu, pas ce qui est vrai : essaie le code avant de décider. Quand 3 personnes différentes signalent le même code en 14 jours, il repasse tout seul « À tester » et son historique l’explique.</InfoTip></h1>
            <p>Ce que les visiteurs signalent sur les codes : refusé au paiement, expiré, mauvais créateur… Vérifie, puis accepte ou écarte.</p>
          </div>
          <div className="adm-head-actions"><RefreshButton /></div>
        </div>
        <div className="adm-tabs" role="group" aria-label="Statut">
          {TABS.map(tab => <button key={tab.value} type="button" className="adm-tab" aria-pressed={status === tab.value} onClick={() => setStatus(tab.value)}>{tab.label} <span className="adm-tab-n">{countOf(tab.value)}</span></button>)}
        </div>
        <div className="adm-toolbar">
          <label htmlFor="report-search" className="sr-only">Rechercher un signalement</label>
          <input id="report-search" className="adm-search" type="search" placeholder="Code, outil, créateur ou note…" value={query} onChange={event => setQuery(event.target.value)} />
          <label htmlFor="report-reason" className="sr-only">Motif</label>
          <AdminSelect id="report-reason" variant="filter" ariaLabel="Motif" value={reason} onChange={value => setReason(value as ReportReason | '')}
            options={[{ value: '', label: 'Tous les motifs' }, ...REPORT_REASONS.map(value => ({ value, label: REPORT_REASON_LABELS[value] }))]} />
          {view !== 'table' && <SortControl sort={sort} id="report-sort" />}
          <span className="adm-count" role="status">{sort.items.length} sur {items.length}</span>
          <ViewToggle view={view} onChange={setView} />
        </div>
        <div ref={topRef} className="adm-list-top" />
        {error && <div className="notice notice-error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
        {sort.items.length === 0 ? (
          <div className="adm-empty">{status === 'new' && items.length > 0 ? 'Aucun signalement à traiter. Tout est à jour.' : items.length === 0 ? 'Aucun signalement pour le moment.' : 'Aucun signalement ne correspond.'}</div>
        ) : view === 'table' ? (
          <div className="adm-table-wrap adm-page-enter" key={`table-${current.page}`}>
            <table className="adm-table">
              <thead>
                <tr><SortHeader sort={sort} field="date">Date</SortHeader><SortHeader sort={sort} field="reason">Motif</SortHeader><SortHeader sort={sort} field="code">Code</SortHeader><SortHeader sort={sort} field="tool">Outil</SortHeader><SortHeader sort={sort} field="creator">Créateur</SortHeader><th scope="col">Note</th><th scope="col">Statut</th><th scope="col"><span className="sr-only">Décision</span></th></tr>
              </thead>
              <tbody>
                {current.items.map(item => (
                  <tr key={item.id} data-open onClick={openOnClick(() => setSelectedId(item.id))}>
                    <td className="adm-cell-muted adm-cell-nowrap">{dateShort(item.createdAt)}</td>
                    <td className="adm-cell-wrap">{item.reasonLabel}</td>
                    <td className="mono"><span className="adm-code-cell"><button type="button" className="adm-open" onClick={() => setSelectedId(item.id)}>{label(item)}</button>{item.code && <CopyCode code={item.code} />}</span></td>
                    <td className="adm-cell-wrap">{item.toolName}</td>
                    <td className="adm-cell-wrap">{item.creatorName}</td>
                    <td className="adm-cell-muted adm-cell-wrap">{item.note || '—'}</td>
                    <td><StatusDot tone={STATUS_TONE[item.status]}>{STATUS_NAME[item.status]}</StatusDot></td>
                    <td><div className="adm-cell-actions">{buttons(item)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="adm-grid adm-page-enter" key={`grid-${current.page}`}>
            {current.items.map(item => (
              <article className="adm-card" key={item.id} data-open onClick={openOnClick(() => setSelectedId(item.id))}>
                <div className="adm-card-row"><button type="button" className="mono adm-open" onClick={() => setSelectedId(item.id)}>{label(item)}</button>{item.code && <CopyCode code={item.code} />}<span className="adm-card-date">{parisDate(item.createdAt, { day: '2-digit', month: '2-digit' })}</span><StatusDot tone={STATUS_TONE[item.status]}>{STATUS_NAME[item.status]}</StatusDot></div>
                <p className="adm-card-line" title={`${item.toolName} · ${item.creatorName}`}>{item.reasonLabel} <span>· {item.toolName} · {item.creatorName}</span></p>
                <p className="adm-card-sub is-quote">{item.note ? `« ${item.note} »` : 'Sans note'}{item.status === 'new' && item.openOnCode > 1 ? ` · ${item.openOnCode} signalements en attente sur ce code` : ''}</p>
                <div className="adm-card-foot">{buttons(item)}</div>
              </article>
            ))}
          </div>
        )}
        <Pagination current={current} onChange={goTo} label="signalements" size={size} onSizeChange={changeSize} />
        <AdminDrawer open={selected !== null} onClose={() => setSelectedId(null)} label={`Signalement ${selected ? label(selected) : ''}`} eyebrow="Signalement"
          title={selected && <span className="adm-code-cell"><span className="mono">{label(selected)}</span>{selected.code && <CopyCode code={selected.code} />}</span>}
          aside={selected && <StatusDot tone={STATUS_TONE[selected.status]}>{STATUS_NAME[selected.status]}</StatusDot>}
          actions={selected && buttons(selected)}>
          {selected && <>
            <DetailList items={[
              { label: 'Motif', value: selected.reasonLabel },
              { label: 'Outil', value: <a href={`/tools/${selected.toolSlug}`} target="_blank" rel="noopener noreferrer">{selected.toolName} ↗</a> },
              { label: 'Créateur', value: selected.creatorName },
              { label: 'Réduction', value: selected.discount },
              { label: 'Statut du code', value: selected.archived ? 'Archivé' : selected.codeStatus === 'verified' ? 'Source vérifiée' : selected.codeStatus === 'to_test' ? 'À tester' : selected.codeStatus === 'rejected' ? 'Rejeté' : 'En attente' },
              { label: 'Signalé le', value: parisDate(selected.createdAt, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) },
              { label: 'Traité le', value: selected.handledAt && parisDate(selected.handledAt, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) },
              { label: 'En attente sur ce code', value: selected.openOnCode },
            ]} />
            {selected.note && <p className="adm-detail-quote">« {selected.note} »</p>}
          </>}
        </AdminDrawer>
      </div>
    </main>
  );
}
