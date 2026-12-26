'use client';
// Fenêtre de saisie d'un code : nouveau code, modification, ou validation d'une proposition.
// Tout est enregistré en base par /api/admin/codes, puis la page est rechargée côté serveur (router.refresh).
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { afterDialogClose } from '@/lib/admin-dialog';
import type { Category, Code, CodeStatus } from '@/lib/data';
import type { ToolOption } from '@/lib/codes-admin';
import { AdminSelect } from '@/components/admin-select';
import { matchCategory } from '@/lib/category-match';
import { codeFormatError, findDuplicateCode, normalizeCode, MAX_CODE_LENGTH, type ExistingCode } from '@/lib/code-format';
import { confirmAction } from '@/components/admin-ask';
import { CategoryFinder } from '@/components/admin-category-finder';
import { toolWithSameSite } from '@/lib/tool-form-fill';
import { countryName, DISCOUNT_KINDS, DISCOUNT_KIND_LABELS, MIN_PURCHASE_MAX, hasSuggestion, type ConditionSuggestion } from '@/lib/code-conditions';
import { applySuggestion, conditionsBody, EMPTY_FIELDS, fieldsOf, type ConditionFields } from '@/lib/code-conditions-form';

export type EditorTarget =
  | { kind: 'create' }
  | { kind: 'edit'; code: Code }
  | { kind: 'submission'; submission: { id: string; tool_name: string; creator_name: string; code: string; discount_label: string; source_url: string; creator_link: string | null; category: string | null; comment?: string | null } };

const NEW_TOOL = '__new__';
const statusOptions: { value: CodeStatus; label: string; hint: string }[] = [
  { value: 'to_test', label: 'À tester', hint: 'visible sur le site, pas encore essayé' },
  { value: 'verified', label: 'Source vérifiée', hint: 'la source est vérifiée : le code vient bien du créateur' },
  { value: 'pending', label: 'En attente', hint: 'masqué, à compléter' },
  { value: 'rejected', label: 'Rejeté', hint: 'masqué, ne marche pas' },
];

type Initial = { toolSlug: string; newToolName: string; newToolCategory: string; newToolWebsite: string; creatorName: string; code: string; discount: string; sourceUrl: string; sourceTitle: string; creatorLink: string; status: CodeStatus; note: string; expiresOn: string } & ConditionFields;

function initialValues(target: EditorTarget, tools: ToolOption[], categories: Category[]): Initial {
  const empty: Initial = { toolSlug: '', newToolName: '', newToolCategory: '', newToolWebsite: '', creatorName: '', code: '', discount: '', sourceUrl: '', sourceTitle: '', creatorLink: '', status: 'to_test', note: '', expiresOn: '', ...EMPTY_FIELDS };
  if (target.kind === 'edit') {
    const { code } = target;
    return { ...empty, toolSlug: code.toolSlug, creatorName: code.foundByMerkod ? '' : code.creator, code: code.code, discount: code.discount, sourceUrl: code.source, sourceTitle: code.sourceTitle, creatorLink: code.creatorLink ?? '', status: code.status, note: code.note ?? '', expiresOn: code.expiresOn ?? '', ...fieldsOf(code.conditions) };
  }
  if (target.kind === 'submission') {
    const { submission } = target;
    const tool = tools.find(item => item.name.toLowerCase() === submission.tool_name.trim().toLowerCase());
    // La catégorie choisie par le visiteur, si elle existe ; sinon l'admin la choisit (jamais une catégorie au hasard).
    const category = matchCategory(categories, submission.category);
    const comment = submission.comment?.trim();
    return {
      ...empty,
      toolSlug: tool?.slug ?? NEW_TOOL, newToolName: tool ? '' : submission.tool_name, newToolCategory: category?.slug ?? empty.newToolCategory,
      creatorName: submission.creator_name, code: normalizeCode(submission.code), discount: submission.discount_label, sourceUrl: submission.source_url, creatorLink: submission.creator_link ?? '',
      note: comment ? `Commentaire du visiteur : ${comment}`.slice(0, 1000) : '',
    };
  }
  return empty;
}

/** Lien vers un code du catalogue dans la liste des codes. */
function codeHref(code: string): string { return `/admin/codes?q=${encodeURIComponent(code)}`; }

export function CodeEditor({ target, tools, categories, creators, existing = [], ai, suggestions = {}, onClose, onSaved }: {
  target: EditorTarget | null; tools: ToolOption[]; categories: Category[]; creators: string[];
  /** État de l'IA pour « Trouver la catégorie » d'un nouvel outil (grisé si coupée ou plafond atteint). */
  ai: { active: boolean; label: string };
  /** Les codes du catalogue (archivés compris si possible), pour prévenir d'un doublon avant l'envoi. */
  existing?: readonly ExistingCode[];
  /** Conditions lues par la vérification IA, par code : proposées à l'admin, jamais écrites sans son clic. */
  suggestions?: Record<string, ConditionSuggestion>;
  onClose: () => void; onSaved?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [values, setValues] = useState<Initial>(() => initialValues(target ?? { kind: 'create' }, tools, categories));
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [saving, setSaving] = useState(false);

  // Outils et catégories lus au moment d'ouvrir : une catégorie créée depuis la fenêtre recharge la page
  // (router.refresh) sans effacer ce qui est déjà saisi.
  const lists = useRef({ tools, categories });
  lists.current = { tools, categories };

  useEffect(() => {
    if (!target) { dialog.current?.close(); return; }
    setValues(initialValues(target, lists.current.tools, lists.current.categories));
    setError('');
    setErrorCode('');
    setSaving(false);
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [target]);

  const closed = () => afterDialogClose(() => { if (!dialog.current?.open) onClose(); });
  if (!target) return <dialog ref={dialog} className="adm-dialog adm-drawer" onClose={closed} />;

  const set = <K extends keyof Initial>(key: K) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValues(current => ({ ...current, [key]: event.target.value }));
  const title = target.kind === 'create' ? 'Nouveau code' : target.kind === 'edit' ? `Modifier ${target.code.code || 'l’offre par lien'}` : 'Valider la proposition';
  const isNewTool = values.toolSlug === NEW_TOOL;
  const typedCode = normalizeCode(values.code);
  const formatError = typedCode ? codeFormatError(typedCode) : null;
  const sameSite = isNewTool ? toolWithSameSite(tools.map(tool => ({ ...tool, id: tool.slug })), values.newToolWebsite) : null;
  const suggestion = target.kind === 'edit' ? suggestions[target.code.id] : undefined;
  const duplicate = isNewTool ? undefined : findDuplicateCode(existing, values.toolSlug, values.code, target.kind === 'edit' ? target.code.id : undefined);

  async function send(url: string, method: string, body: unknown) {
    setSaving(true);
    setError('');
    setErrorCode('');
    try {
      const response = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({})) as { error?: string; duplicateId?: string };
      if (!response.ok) {
        setError(result.error || 'L’enregistrement a échoué.');
        if (result.duplicateId) setErrorCode(typedCode);
        setSaving(false);
        return;
      }
      dialog.current?.close();
      onSaved?.();
      router.refresh();
    } catch {
      setError('L’enregistrement a échoué. Vérifie ta connexion.');
      setSaving(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const body = {
      ...(isNewTool ? { newTool: { name: values.newToolName, categorySlug: values.newToolCategory, website: values.newToolWebsite } } : { toolSlug: values.toolSlug }),
      creatorName: values.creatorName, code: values.code, discount: values.discount, sourceUrl: values.sourceUrl, sourceTitle: values.sourceTitle,
      creatorLink: values.creatorLink, status: values.status, note: values.note, expiresOn: values.expiresOn, conditions: conditionsBody(values),
      ...(target?.kind === 'submission' ? { submissionId: target.submission.id } : {}),
    };
    if (target?.kind === 'edit') void send(`/api/admin/codes/${target.code.id}`, 'PATCH', body);
    else void send('/api/admin/codes', 'POST', body);
  }

  async function archive() {
    if (target?.kind !== 'edit') return;
    const restoring = target.code.archived;
    if (!restoring && !(await confirmAction('Archiver ce code ? Il disparaît du site et des statistiques. Tu pourras le restaurer depuis l’onglet Archivés.', { confirmLabel: 'Archiver', danger: true }))) return;
    void send(`/api/admin/codes/${target.code.id}`, 'PATCH', { action: restoring ? 'restore' : 'archive' });
  }

  return (
    <dialog ref={dialog} className="adm-dialog adm-drawer" aria-labelledby="code-editor-title" onClose={closed}>
      <form className="adm-form" onSubmit={submit}>
        <div className="adm-dialog-head">
          <h2 id="code-editor-title">{title}</h2>
          <button type="button" className="adm-icon-btn" aria-label="Fermer" onClick={() => dialog.current?.close()}>✕</button>
        </div>
        {target.kind === 'submission' && <p className="adm-dialog-intro">Vérifie et complète la proposition. En l’enregistrant, elle passe en « Validée » et devient un code du catalogue.</p>}

        <div className="adm-form-grid">
          <div className="field">
            <label htmlFor="ce-tool">Outil</label>
            <AdminSelect
              id="ce-tool" value={values.toolSlug} onChange={toolSlug => setValues(current => ({ ...current, toolSlug }))} required
              placeholder="Choisir un outil…" searchPlaceholder="Rechercher un outil ou une catégorie…"
              options={[...tools.map(tool => ({ value: tool.slug, label: tool.name, hint: tool.category })), { value: NEW_TOOL, label: '+ Nouvel outil', pinned: true }]}
            />
          </div>
          <div className="field">
            <label htmlFor="ce-creator">Créateur</label>
            <input id="ce-creator" list="ce-creators" value={values.creatorName} onChange={set('creatorName')} maxLength={160} placeholder="Vide : « Trouvé par Merkod »" />
            <datalist id="ce-creators">{creators.map(name => <option key={name} value={name} />)}</datalist>
          </div>
          {isNewTool && (
            <fieldset className="adm-fieldset">
              <legend>Nouvel outil</legend>
              <div className="field"><label htmlFor="ce-tool-name">Nom</label><input id="ce-tool-name" value={values.newToolName} onChange={set('newToolName')} required maxLength={120} /></div>
              <div className="field"><label htmlFor="ce-tool-cat">Catégorie</label><AdminSelect id="ce-tool-cat" value={values.newToolCategory} onChange={newToolCategory => setValues(current => ({ ...current, newToolCategory }))} options={categories.map(category => ({ value: category.slug, label: category.name }))} placeholder="Choisir une catégorie…" searchPlaceholder="Rechercher une catégorie…" required /></div>
              <div className="field"><label htmlFor="ce-tool-site">Site officiel</label><input id="ce-tool-site" value={values.newToolWebsite} onChange={set('newToolWebsite')} required placeholder="exemple.com" maxLength={300} aria-describedby={sameSite ? 'ce-tool-site-dup' : undefined} />
                {sameSite && <small id="ce-tool-site-dup" className="adm-field-warn">Cet outil existe déjà : <b>{sameSite.name}</b>. <button type="button" className="adm-link-btn" onClick={() => setValues(current => ({ ...current, toolSlug: sameSite.slug }))}>Le choisir</button></small>}</div>
              <CategoryFinder
                key={target.kind === 'submission' ? target.submission.id : target.kind}
                form={{ name: values.newToolName, categorySlug: values.newToolCategory, website: values.newToolWebsite, description: '', priority: 3 }}
                categories={categories} ai={ai} hint="Lit le site officiel, choisit la catégorie et corrige l’orthographe du nom."
                onFill={next => setValues(current => ({ ...current, newToolName: next.name, newToolCategory: next.categorySlug }))}
              />
            </fieldset>
          )}
          <div className="field">
            <label htmlFor="ce-code">Code{values.creatorLink.trim() ? ' (facultatif avec un lien)' : ''}</label>
            <input
              id="ce-code" className="mono" value={values.code} required={!values.creatorLink.trim()} maxLength={MAX_CODE_LENGTH + 10} autoCapitalize="characters" spellCheck={false}
              onChange={event => setValues(current => ({ ...current, code: event.target.value.toLocaleUpperCase('fr-FR') }))}
              aria-invalid={Boolean(formatError || duplicate) || undefined} aria-describedby="ce-code-hint"
            />
            {duplicate ? (
              <small id="ce-code-hint" className="adm-field-warn" role="status">
                Ce code existe déjà pour cet outil{duplicate.archived ? ', dans les archives' : ''}. <a href={codeHref(duplicate.code)} target="_blank" rel="noreferrer">Voir le code</a>
              </small>
            ) : formatError ? (
              <small id="ce-code-hint" className="adm-field-warn" role="status">{formatError}</small>
            ) : (
              <small id="ce-code-hint">Lettres, chiffres et tirets, sans espace. Vide si le créateur donne seulement un lien.</small>
            )}
          </div>
          <div className="field"><label htmlFor="ce-discount">Réduction</label><input id="ce-discount" value={values.discount} onChange={set('discount')} required maxLength={240} placeholder="-20 %, 3 mois offerts…" /></div>
          <div className="field adm-span-2"><label htmlFor="ce-source">Lien de la source</label><input id="ce-source" type="url" value={values.sourceUrl} onChange={set('sourceUrl')} maxLength={1000} placeholder="https://… (vidéo, post, story)" /><small>Là où le créateur donne le code. C’est la preuve qu’il est public. Vide : le site de l’outil (pour un code trouvé par Merkod).</small></div>
          <div className="field"><label htmlFor="ce-source-title">Titre de la source</label><input id="ce-source-title" value={values.sourceTitle} onChange={set('sourceTitle')} maxLength={300} /></div>
          <div className="field"><label htmlFor="ce-expires">Valable jusqu’au (facultatif)</label><input id="ce-expires" type="date" value={values.expiresOn} onChange={set('expiresOn')} /><small>Seulement si le créateur donne une date de fin. Le site l’affiche.</small></div>
          <div className="field"><label htmlFor="ce-link">Lien de l’offre{values.code.trim() ? ' (facultatif)' : ''}</label><input id="ce-link" type="url" value={values.creatorLink} onChange={set('creatorLink')} required={!values.code.trim()} maxLength={1000} placeholder="https://…" /><small>Le lien d’affiliation du créateur, ouvert tel quel. Seul moyen d’en profiter s’il n’y a pas de code.</small></div>
          <fieldset className="adm-fieldset adm-span-2" aria-describedby="ce-cond-hint">
            <legend>Conditions du code (facultatif)</legend>
            <p id="ce-cond-hint" className="adm-dialog-intro">Laisse « Inconnu » quand tu ne sais pas : le site n’affiche que ce qui est renseigné. « Non » veut dire que tu sais que le code n’est pas réservé aux nouveaux clients.</p>
            {hasSuggestion(suggestion) && (
              <div className="notice" role="status" data-testid="condition-suggestion">
                <b>Lu par la vérification IA</b>
                {suggestion.text && <> : « {suggestion.text} »</>}
                {Object.keys(suggestion.values).length > 0 && (
                  <ul>
                    {suggestion.values.newCustomersOnly != null && <li>Nouveaux clients : {suggestion.values.newCustomersOnly ? 'oui' : 'non'}</li>}
                    {suggestion.values.minPurchase && <li>Achat minimum : {suggestion.values.minPurchase}</li>}
                    {suggestion.values.countries && <li>Pays : {suggestion.values.countries.map(countryName).join(', ')}</li>}
                    {suggestion.values.discountKind && <li>Type de remise : {DISCOUNT_KIND_LABELS[suggestion.values.discountKind]}</li>}
                  </ul>
                )}
                {Object.keys(suggestion.values).length > 0
                  ? <button type="button" className="adm-btn adm-btn-sm" onClick={() => setValues(current => applySuggestion(current, suggestion.values))}>Remplir avec ces valeurs</button>
                  : <small> Recopie ce qui est sûr dans les champs ci-dessous : rien n’est rempli tout seul.</small>}
              </div>
            )}
            <div className="adm-form-grid">
              <div className="field"><label htmlFor="ce-newcust">Nouveaux clients seulement</label>
                <select id="ce-newcust" value={values.newCustomers} onChange={set('newCustomers')}><option value="">Inconnu</option><option value="yes">Oui</option><option value="no">Non</option></select></div>
              <div className="field"><label htmlFor="ce-minpurchase">Achat minimum</label>
                <input id="ce-minpurchase" value={values.minPurchase} onChange={set('minPurchase')} maxLength={MIN_PURCHASE_MAX} placeholder="Inconnu (ex. 30 €)" /></div>
              <div className="field"><label htmlFor="ce-countries">Pays</label>
                <input id="ce-countries" value={values.countries} onChange={set('countries')} placeholder="Inconnu (ex. FR, BE)" spellCheck={false} autoCapitalize="characters" /><small>Codes à 2 lettres, séparés par une virgule.</small></div>
              <div className="field"><label htmlFor="ce-kind">Type de réduction</label>
                <select id="ce-kind" value={values.discountKind} onChange={set('discountKind')}><option value="">Inconnu</option>{DISCOUNT_KINDS.map(kind => <option key={kind} value={kind}>{DISCOUNT_KIND_LABELS[kind]}</option>)}</select></div>
            </div>
          </fieldset>
          <div className="field adm-span-2">
            <span className="adm-field-label" id="ce-status-label">Statut</span>
            <div className="adm-status-choice" role="radiogroup" aria-labelledby="ce-status-label">
              {statusOptions.map(option => (
                <label key={option.value} className="adm-status-option">
                  <input type="radio" name="status" value={option.value} checked={values.status === option.value} onChange={set('status')} />
                  <span><b>{option.label}</b><small>{option.hint}</small></span>
                </label>
              ))}
            </div>
          </div>
          <div className="field adm-span-2"><label htmlFor="ce-note">Note interne (facultative)</label><textarea id="ce-note" rows={2} value={values.note} onChange={set('note')} maxLength={1000} /></div>
        </div>

        <div className="adm-dialog-foot">
          {error && <div className="notice notice-error adm-foot-error" role="alert">{error}{errorCode && <> <a href={codeHref(errorCode)} target="_blank" rel="noreferrer">Voir le code</a></>}</div>}
          {target.kind === 'edit' && <button type="button" className="adm-btn adm-btn-danger" onClick={archive} disabled={saving}>{target.code.archived ? 'Restaurer' : 'Archiver'}</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="adm-btn" onClick={() => dialog.current?.close()}>Annuler</button>
          <button type="submit" className="adm-btn adm-btn-pri" disabled={saving}>{saving ? 'Enregistrement…' : target.kind === 'submission' ? 'Valider et créer le code' : 'Enregistrer'}</button>
        </div>
      </form>
    </dialog>
  );
}
