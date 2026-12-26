'use client';
import { LinkOfferTag } from '@/components/admin-link-offer-tag';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isPublic, type Category, type Code } from '@/lib/data';
import type { ToolOption } from '@/lib/codes-admin';
import { CodeEditor, type EditorTarget } from '@/components/admin-code-editor';
import { matchesSearch } from '@/lib/admin-search';
import { RETEST_DAYS, staleCodes } from '@/lib/admin-stats';
import { adminExpiry, ADMIN_EXPIRY_DAYS, expiryOf } from '@/lib/code-expiry';
import { ViewToggle, useAdminView } from '@/components/admin-view-toggle';
import { Pagination, usePagination } from '@/components/admin-pagination';
import { LetterBar, SortControl, SortHeader, useAdminSort, type SortField } from '@/components/admin-sort';
import { CopyCode, IconButton, ToolSiteLink, IconLink, StatusDot, type Tone } from '@/components/admin-card';
import { ExportMenu } from '@/components/admin-export-menu';
import { AdminDrawer, DetailList, openOnClick } from '@/components/admin-drawer';
import { RefreshButton } from '@/components/admin-refresh-button';
import { CODE_ORIGINS, CODE_ORIGIN_LABELS, isCodeOrigin, type CodeOrigin } from '@/lib/code-origin';
import { calendarDay, parisDate } from '@/lib/paris-date';
import type { ConditionSuggestion } from '@/lib/code-conditions';

const statusLabel: Record<Code['status'], { label: string; className: string }> = {
  verified: { label: 'Source vérifiée', className: 'adm-pill adm-pill-ok' },
  to_test: { label: 'À tester', className: 'adm-pill adm-pill-warn' },
  pending: { label: 'En attente', className: 'adm-pill' },
  rejected: { label: 'Rejeté', className: 'adm-pill adm-pill-bad' },
};
type Filter = 'all' | 'archived' | 'retest' | 'expiring' | 'expired' | Code['status'];
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Tous' }, { value: 'to_test', label: 'À tester' }, { value: 'retest', label: 'À retester' }, { value: 'pending', label: 'En attente' }, { value: 'verified', label: 'Source vérifiée' }, { value: 'expiring', label: 'Expire bientôt' }, { value: 'expired', label: 'Expirés encore publiés' }, { value: 'rejected', label: 'Rejetés' }, { value: 'archived', label: 'Archivés' },
];
const matchesFilter = (code: Code, filter: Filter, stale: Set<string>) => {
  if (filter === 'archived') return Boolean(code.archived);
  if (filter === 'retest') return stale.has(code.id);
  if (code.archived) return false;
  // Un code rejeté ne compte pas dans les dates de fin : il n'est déjà plus sur le site.
  if (filter === 'expiring') return code.status !== 'rejected' && adminExpiry(code.expiresOn) === 'soon';
  // Expirés encore publiés : la date de fin est passée mais le site montre toujours le code (vérifié ou à tester).
  if (filter === 'expired') return isPublic(code) && adminExpiry(code.expiresOn) === 'expired';
  return filter === 'all' || code.status === filter;
};
const statusTone: Record<Code['status'], Tone> = { verified: 'ok', to_test: 'warn', pending: 'muted', rejected: 'bad' };
const shortTested = (iso: string | null) => iso ? `testé le ${parisDate(iso, { day: 'numeric', month: 'short' })}` : 'jamais testé';
const cardMeta = (code: Code, copies: number) => `${code.creator}${copies > 0 ? ` · ${copies} copie${copies > 1 ? 's' : ''}` : ''} · ${code.votes} vote${code.votes > 1 ? 's' : ''} depuis toujours${code.votes > 0 ? ` · ${code.success} %` : ''} · ${shortTested(code.lastTestedAt)}`;
const testedLabel = (iso: string | null) => iso ? `Testé le ${parisDate(iso, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Jamais testé';
type WithCopies = Code & { copies: number };
const sortFields: SortField<WithCopies>[] = [
  { key: 'created', label: 'Date d’ajout', value: code => code.createdAt },
  { key: 'code', label: 'Code', value: code => code.code, text: true },
  { key: 'tool', label: 'Outil', value: code => code.tool, text: true },
  { key: 'creator', label: 'Créateur', value: code => code.creator, text: true },
  { key: 'votes', label: 'Votes depuis toujours', value: code => code.votes },
  { key: 'success', label: 'Réussite depuis toujours', value: code => code.success },
  { key: 'tested', label: 'Dernier test', value: code => code.lastTestedAt },
  { key: 'copies', label: 'Copies du mois', value: code => code.copies },
];
const isFilter = (value: string | null): value is Filter => filters.some(filter => filter.value === value);

export function CodesView({ codes: rows, tools, categories, copies, ai, suggestions = {} }: { codes: Code[]; tools: ToolOption[]; categories: Category[]; copies: Record<string, number>; ai: { active: boolean; label: string }; suggestions?: Record<string, ConditionSuggestion> }) {
  const codes: WithCopies[] = rows.map(code => ({ ...code, copies: copies[code.id] ?? 0 }));
  const stale = new Set(staleCodes(codes).map(code => code.id));
  const countOf = (value: Filter) => codes.filter(code => matchesFilter(code, value, stale)).length;
  const router = useRouter();
  const [editing, setEditing] = useState<EditorTarget | null>(null);
  const siteOf = new Map(tools.map(tool => [tool.slug, tool.website]));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = codes.find(code => code.id === selectedId) ?? null;
  const [busy, setBusy] = useState('');
  const creators = [...new Set(codes.filter(code => !code.foundByMerkod).map(code => code.creator))].sort((a, b) => a.localeCompare(b, 'fr'));
  async function quick(code: Code, action: 'verify' | 'reject' | 'restore') {
    setBusy(code.id);
    const response = await fetch(`/api/admin/codes/${code.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) }).catch(() => null);
    if (!response?.ok) window.alert('Le changement n’a pas pu être enregistré. Réessaie.');
    setBusy('');
    router.refresh();
  }
  const actions = (code: Code) => code.archived
    ? <button type="button" className="adm-btn" disabled={busy === code.id} onClick={() => quick(code, 'restore')}>Restaurer</button>
    : <span className="adm-quick">
        {(code.status !== 'verified' || stale.has(code.id)) && <button type="button" className="adm-btn adm-btn-ok" disabled={busy === code.id} onClick={() => quick(code, 'verify')} title="Tu l’as essayé et il marche">✓ Marche</button>}
        {code.status !== 'rejected' && <button type="button" className="adm-btn adm-btn-no" disabled={busy === code.id} onClick={() => quick(code, 'reject')} title="Tu l’as essayé et il ne marche pas">✗ Ne marche pas</button>}
      </span>;
  const iconActions = (code: Code) => code.archived
    ? <IconButton icon="restore" label="Restaurer" disabled={busy === code.id} onClick={() => quick(code, 'restore')} />
    : <>
        {(code.status !== 'verified' || stale.has(code.id)) && <IconButton icon="check" tone="ok" label="Il marche (tu l’as essayé)" disabled={busy === code.id} onClick={() => quick(code, 'verify')} />}
        {code.status !== 'rejected' && <IconButton icon="cross" tone="bad" label="Il ne marche pas (tu l’as essayé)" disabled={busy === code.id} onClick={() => quick(code, 'reject')} />}
      </>;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Filter>('all');
  const [view, setView] = useAdminView();
  // Les liens de l'accueil ouvrent la liste déjà filtrée (?status=to_test, ?q=CODE).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('status');
    if (isFilter(fromUrl)) setStatus(fromUrl);
    if (params.get('q')) setQuery(params.get('q') ?? '');
  }, []);
  const [origin, setOrigin] = useState<CodeOrigin | 'all'>('all');
  const origins = CODE_ORIGINS.filter(value => codes.some(code => code.origin === value));
  const filtered = codes.filter(code => matchesFilter(code, status, stale) && (origin === 'all' || code.origin === origin) && matchesSearch([code.code, code.tool, code.creator, code.discount, code.sourceTitle, code.note ?? ''], query));
  const sort = useAdminSort(filtered, sortFields, 'tool');
  const visible = sort.items;
  const { current, goTo, topRef, size, changeSize } = usePagination(visible, `${status}|${origin}|${query}|${sort.resetKey}`);
  return (
    <main className="adm-page">
      <div className="container">
        <div className="adm-head">
          <div>
            <span className="eyebrow">Catalogue</span>
            <h1>Codes</h1>
            <p>Vérifie la source, complète la réduction, puis publie uniquement les codes fiables. Seuls les codes à source vérifiée et à tester sont visibles sur le site.</p>
          </div>
          <div className="adm-head-actions"><RefreshButton /><ExportMenu type="codes" /><button type="button" className="adm-btn adm-btn-pri" onClick={() => setEditing({ kind: 'create' })}>+ Nouveau code</button></div>
        </div>
        <div className="adm-tabs" role="group" aria-label="Statut">
          {filters.map(filter => <button key={filter.value} type="button" className="adm-tab" aria-pressed={status === filter.value} onClick={() => setStatus(filter.value)}>{filter.label} {(filter.value === 'to_test' || filter.value === 'retest' || filter.value === 'expiring') && countOf(filter.value) > 0 && status !== filter.value ? <span className="adm-count-badge">{countOf(filter.value)}</span> : <span className="adm-tab-n">{countOf(filter.value)}</span>}</button>)}
        </div>
        {status === 'retest' && <p className="adm-hint">Codes à source vérifiée il y a plus de {RETEST_DAYS} jours, ou jamais testés depuis l’import. Essaie-les à nouveau : « ✓ Marche » remet la date du test à aujourd’hui.</p>}
        {status === 'expiring' && <p className="adm-hint">Codes dont la date de fin tombe dans les {ADMIN_EXPIRY_DAYS} prochains jours. Cherche chez le créateur s’il a donné un nouveau code, pour le remplacer à temps.</p>}
        {status === 'expired' && <p className="adm-hint">Codes encore publiés dont la date de fin est passée. Le site les range déjà dans « Codes expirés », hors de la liste principale : revérifie-les (corrige la date si le créateur l’a prolongée) ou archive-les.</p>}
        <div className="adm-toolbar">
          <label htmlFor="code-search" className="sr-only">Rechercher un code</label>
          <input id="code-search" className="adm-search" type="search" placeholder="Rechercher un code, un outil, un créateur…" value={query} onChange={event => setQuery(event.target.value)} />
          <label htmlFor="code-origin" className="sr-only">Origine</label>
          <select id="code-origin" className="adm-filter-select" value={origin} onChange={event => setOrigin(isCodeOrigin(event.target.value) ? event.target.value : 'all')}>
            <option value="all">Toutes les origines</option>
            {origins.map(value => <option key={value} value={value}>{CODE_ORIGIN_LABELS[value]}</option>)}
          </select>
          {view !== 'table' && <SortControl sort={sort} id="code-sort" />}
          <span className="adm-count" role="status">{visible.length} sur {countOf(status)}</span>
          <ViewToggle view={view} onChange={setView} />
        </div>
        <LetterBar sort={sort} />
        <div ref={topRef} className="adm-list-top" />
        {visible.length === 0 ? <div className="adm-empty">Aucun code ne correspond à cette recherche.</div> : view === 'table' ? (
          <div className="adm-table-wrap adm-page-enter" key={`table-${current.page}`}>
            <table className="adm-table">
              <thead>
                <tr><SortHeader sort={sort} field="code">Code</SortHeader><SortHeader sort={sort} field="tool">Outil</SortHeader><th scope="col">Réduction</th><SortHeader sort={sort} field="creator">Créateur</SortHeader><SortHeader sort={sort} field="votes">Votes (depuis toujours)</SortHeader><SortHeader sort={sort} field="success">Réussite (depuis toujours)</SortHeader><SortHeader sort={sort} field="copies">Copies</SortHeader><th scope="col">Statut</th><SortHeader sort={sort} field="tested">Test</SortHeader><th scope="col"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {current.items.map(code => (
                  <tr key={code.id} data-open onClick={openOnClick(() => setSelectedId(code.id))}>
                    <td className="mono"><span className="adm-code-cell"><button type="button" className="adm-open" title={`Voir le détail de ${code.code || 'l’offre par lien'}`} onClick={() => setSelectedId(code.id)}>{code.code || <LinkOfferTag />}</button>{code.code && <CopyCode code={code.code} />}</span></td>
                    <td className="adm-cell-nowrap"><ToolSiteLink name={code.tool} website={siteOf.get(code.toolSlug)} /></td>
                    <td className="adm-cell-wrap">{code.discount}</td>
                    <td className="adm-cell-wrap">{code.creator}</td>
                    <td className="adm-cell-muted">{code.votes}</td>
                    <td className="adm-cell-muted adm-cell-nowrap">{code.success} %</td>
                    <td className="adm-cell-muted" title="Copies ce mois-ci (clics sur le lien pour une offre sans code)">{code.copies}</td>
                    <td><span className={statusLabel[code.status].className}>{statusLabel[code.status].label}</span></td>
                    <td className="adm-cell-muted adm-cell-nowrap">{testedLabel(code.lastTestedAt)}</td>
                    <td><div className="adm-cell-actions">{actions(code)}<a href={code.source} target="_blank" rel="noopener noreferrer">Source ↗</a><button type="button" className="adm-btn" onClick={() => setEditing({ kind: 'edit', code })}>Modifier</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="adm-grid adm-page-enter" key={`grid-${current.page}`}>
            {current.items.map(code => (
              <article className="adm-card" key={code.id} data-open onClick={openOnClick(() => setSelectedId(code.id))}>
                <div className="adm-card-row"><button type="button" className="mono adm-open" title={`Voir le détail de ${code.code || 'l’offre par lien'}`} onClick={() => setSelectedId(code.id)}>{code.code || <LinkOfferTag />}</button>{code.code && <CopyCode code={code.code} />}<StatusDot tone={statusTone[code.status]}>{statusLabel[code.status].label}</StatusDot></div>
                <p className="adm-card-line" title={`${code.tool} · ${code.discount}`}><ToolSiteLink name={code.tool} website={siteOf.get(code.toolSlug)} /> <span>· {code.discount}</span></p>
                <div className="adm-card-foot">
                  <span className="adm-card-meta" title={[cardMeta(code, code.copies), code.note && `Note : ${code.note}`].filter(Boolean).join('\n')}>{cardMeta(code, code.copies)}</span>
                  {iconActions(code)}
                  <IconLink icon="external" label="Voir la source" href={code.source} external />
                  <IconButton icon="edit" label="Modifier" onClick={() => setEditing({ kind: 'edit', code })} />
                </div>
              </article>
            ))}
          </div>
        )}
        <Pagination current={current} onChange={goTo} label="codes" size={size} onSizeChange={changeSize} />
        <AdminDrawer open={selected !== null} onClose={() => setSelectedId(null)} label={`Détail du code ${selected?.code || 'par lien'}`} eyebrow={selected?.archived ? 'Code archivé' : 'Code'}
          title={selected && <span className="adm-code-cell">{selected.code ? <><span className="mono">{selected.code}</span><CopyCode code={selected.code} /></> : <LinkOfferTag />}</span>}
          aside={selected && <StatusDot tone={statusTone[selected.status]}>{statusLabel[selected.status].label}</StatusDot>}
          actions={selected && <>{actions(selected)}<span style={{ flex: 1 }} /><button type="button" className="adm-btn adm-btn-pri" onClick={() => setEditing({ kind: 'edit', code: selected })}>Modifier</button></>}>
          {selected && <>
            <DetailList items={[
              { label: 'Outil', value: <><ToolSiteLink name={selected.tool} website={siteOf.get(selected.toolSlug)} /> · <a href={`/admin/outils?q=${encodeURIComponent(selected.tool)}`}>fiche admin</a></> },
              { label: 'Réduction', value: selected.discount },
              { label: 'Créateur', value: <a href={`/admin/createurs?q=${encodeURIComponent(selected.creator)}`}>{selected.creator}</a> },
              { label: 'Copies ce mois-ci', value: String(selected.copies) },
            ]} />
            <span className="eyebrow">Source</span>
            <DetailList items={[
              { label: 'Trouvé par', value: selected.origin && CODE_ORIGIN_LABELS[selected.origin] },
              { label: 'Source', value: <a href={selected.source} target="_blank" rel="noopener noreferrer">{selected.sourceTitle || 'Ouvrir la source'} ↗</a> },
              { label: 'Lien de l’offre', value: selected.creatorLink && <a href={selected.creatorLink} target="_blank" rel="noopener noreferrer">Ouvrir ↗</a> },
            ]} />
            <span className="eyebrow">Tests et dates</span>
            <DetailList items={[
              { label: 'Votes', value: selected.votes > 0 ? `${selected.votes} vote${selected.votes > 1 ? 's' : ''} depuis toujours · ${selected.success} % de réussite` : 'Aucun vote' },
              { label: 'Dernier test', value: testedLabel(selected.lastTestedAt) + (stale.has(selected.id) ? ' · à retester' : '') },
              { label: 'Testé au paiement', value: selected.paymentTestedAt && parisDate(selected.paymentTestedAt, { day: 'numeric', month: 'long', year: 'numeric' }) },
              { label: 'Valable jusqu’au', value: selected.expiresOn && `${calendarDay(selected.expiresOn, { day: 'numeric', month: 'long', year: 'numeric' })}${expiryOf(selected.expiresOn).state === 'expired' ? ' · date passée' : ''}` },
              { label: 'Ajouté le', value: parisDate(selected.createdAt, { day: 'numeric', month: 'long', year: 'numeric' }) },
            ]} />
            {selected.note && <p className="adm-detail-quote">Note : {selected.note}</p>}
          </>}
        </AdminDrawer>
        <CodeEditor target={editing} tools={tools} categories={categories} creators={creators} existing={codes} ai={ai} suggestions={suggestions} onClose={() => setEditing(null)} />
      </div>
    </main>
  );
}
