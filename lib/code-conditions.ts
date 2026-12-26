// Conditions d'un code promo (ADR-0052) : toutes facultatives, nul veut dire « inconnu » (jamais « non »).
// Sans base ni réseau : importable par le schéma, le serveur et les composants client.

export const DISCOUNT_KINDS = ['percent', 'amount', 'free_trial', 'free_shipping', 'other'] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

export const MIN_PURCHASE_MAX = 40;
export const COUNTRIES_MAX = 250;

export type CodeConditions = {
  /** Réservé aux nouveaux clients : vrai, faux, ou nul quand on ne sait pas. */
  newCustomersOnly: boolean | null;
  /** Achat minimum, texte court (« 30 € »), nul quand on ne sait pas. */
  minPurchase: string | null;
  /** Pays où le code marche (codes ISO à 2 lettres), nul quand on ne sait pas. */
  countries: string[] | null;
  discountKind: DiscountKind | null;
};

export const EMPTY_CONDITIONS: CodeConditions = { newCustomersOnly: null, minPurchase: null, countries: null, discountKind: null };

export type ConditionsResult = { ok: true; value: CodeConditions } | { ok: false; error: string };

const isBlank = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
export const isDiscountKind = (value: unknown): value is DiscountKind => typeof value === 'string' && (DISCOUNT_KINDS as readonly string[]).includes(value);

/** Valide et normalise les conditions envoyées au serveur. Les champs vides restent nuls (« inconnu »). */
export function parseCodeConditions(input: unknown): ConditionsResult {
  if (input === undefined || input === null) return { ok: true, value: { ...EMPTY_CONDITIONS } };
  if (typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Conditions invalides.' };
  const raw = input as Record<string, unknown>;
  const value: CodeConditions = { ...EMPTY_CONDITIONS };

  if (!isBlank(raw.newCustomersOnly)) {
    if (typeof raw.newCustomersOnly !== 'boolean') return { ok: false, error: 'Nouveaux clients : oui ou non.' };
    value.newCustomersOnly = raw.newCustomersOnly;
  }

  if (!isBlank(raw.minPurchase)) {
    if (typeof raw.minPurchase !== 'string') return { ok: false, error: 'Achat minimum invalide.' };
    const text = raw.minPurchase.trim();
    if (text.length > MIN_PURCHASE_MAX) return { ok: false, error: `Achat minimum : ${MIN_PURCHASE_MAX} caractères au plus.` };
    value.minPurchase = text;
  }

  if (raw.countries !== undefined && raw.countries !== null) {
    if (!Array.isArray(raw.countries) || raw.countries.length > COUNTRIES_MAX) return { ok: false, error: 'Pays invalides.' };
    const countries: string[] = [];
    for (const item of raw.countries) {
      if (typeof item !== 'string' || !/^[A-Za-z]{2}$/.test(item.trim())) return { ok: false, error: 'Pays : codes à 2 lettres (FR, BE…).' };
      const country = item.trim().toUpperCase();
      if (!countries.includes(country)) countries.push(country);
    }
    value.countries = countries.length > 0 ? countries : null;
  }

  if (!isBlank(raw.discountKind)) {
    if (!isDiscountKind(raw.discountKind)) return { ok: false, error: 'Type de remise inconnu.' };
    value.discountKind = raw.discountKind;
  }

  return { ok: true, value };
}

// ── Lecture, étiquettes du site et notes de modification (lot B2) ──

/** Les conditions d'un code lues en base : un champ absent reste nul (« inconnu »). */
export function conditionsFromRow(row: { newCustomersOnly?: boolean | null; minPurchase?: string | null; countries?: string[] | null; discountKind?: DiscountKind | null }): CodeConditions {
  const minPurchase = row.minPurchase?.trim();
  return {
    newCustomersOnly: typeof row.newCustomersOnly === 'boolean' ? row.newCustomersOnly : null,
    minPurchase: minPurchase ? minPurchase : null,
    countries: Array.isArray(row.countries) && row.countries.length > 0 ? row.countries : null,
    discountKind: isDiscountKind(row.discountKind) ? row.discountKind : null,
  };
}

/** Vrai quand au moins une condition est renseignée (« non » compte : c'est une réponse). */
export function hasConditions(conditions: CodeConditions | null | undefined): boolean {
  return Boolean(conditions && (conditions.newCustomersOnly !== null || conditions.minPurchase !== null || conditions.countries !== null || conditions.discountKind !== null));
}

export const DISCOUNT_KIND_LABELS: Record<DiscountKind, string> = {
  percent: 'Pourcentage',
  amount: 'Montant fixe',
  free_trial: 'Essai gratuit',
  free_shipping: 'Livraison offerte',
  other: 'Autre',
};

/** Nom d'un pays en français d'après son code ISO ; le code lui-même si le navigateur ne le connaît pas. */
export function countryName(code: string): string {
  try { return new Intl.DisplayNames(['fr'], { type: 'region' }).of(code.toUpperCase()) ?? code; } catch { return code; }
}

const MAX_COUNTRY_LABELS = 3;

/**
 * Étiquettes à poser sur le coupon : seulement les conditions CONNUES, dans l'ordre nouveaux clients, achat minimum, pays,
 * type de réduction. Une condition inconnue (nul) n'a pas d'étiquette, et « non » (false) non plus : rien ne dit
 * « sans condition ». Le type « Autre » n'apprend rien au visiteur, on ne l'affiche pas.
 */
export function conditionLabels(code: { conditions?: CodeConditions | null }): string[] {
  const conditions = code.conditions;
  if (!conditions) return [];
  const labels: string[] = [];
  if (conditions.newCustomersOnly === true) labels.push('Nouveaux clients');
  const minPurchase = conditions.minPurchase?.trim();
  if (minPurchase) labels.push(/^(d[èe]s|min)/i.test(minPurchase) ? minPurchase : `Dès ${minPurchase}`);
  if (conditions.countries && conditions.countries.length > 0) {
    const names = conditions.countries.map(countryName);
    labels.push(names.length > MAX_COUNTRY_LABELS ? `${names.slice(0, MAX_COUNTRY_LABELS).join(', ')} +${names.length - MAX_COUNTRY_LABELS}` : names.join(', '));
  }
  if (conditions.discountKind && conditions.discountKind !== 'other') labels.push(DISCOUNT_KIND_LABELS[conditions.discountKind]);
  return labels;
}

const unknown = 'inconnu';
const describeOne = (conditions: CodeConditions) => ({
  'nouveaux clients': conditions.newCustomersOnly === null ? unknown : conditions.newCustomersOnly ? 'oui' : 'non',
  'achat minimum': conditions.minPurchase ?? unknown,
  pays: conditions.countries ? conditions.countries.join(', ') : unknown,
  'type de remise': conditions.discountKind ? DISCOUNT_KIND_LABELS[conditions.discountKind].toLowerCase() : unknown,
});

/** Phrase pour code_logs quand les conditions changent (« Conditions : nouveaux clients inconnu → oui »), nulle sans changement. */
export function describeConditionChanges(before: CodeConditions, after: CodeConditions): string | null {
  const a = describeOne(before), b = describeOne(after);
  const changes = (Object.keys(a) as (keyof typeof a)[]).filter(key => a[key] !== b[key]).map(key => `${key} ${a[key]} → ${b[key]}`);
  return changes.length > 0 ? `Conditions : ${changes.join(' ; ')}.` : null;
}

// ── Suggestions de la vérification IA ──

export type ConditionSuggestion = {
  /** Valeurs lues dans des champs structurés : seulement celles qui sont réellement là, jamais devinées. */
  values: Partial<CodeConditions>;
  /** Phrase libre « conditions » lue par l'IA, montrée telle quelle en aide à la lecture. */
  text: string | null;
};

const NOT_RECORDED: ConditionSuggestion = { values: {}, text: null };

/**
 * Ce que la dernière vérification IA propose pour un code. L'extraction (lib/ai-extract.ts) ne porte aujourd'hui qu'une
 * phrase libre « conditions » : elle est reprise telle quelle et rien n'est converti en champ (pas de condition devinée).
 * Si l'extraction contient un jour des champs structurés (newCustomersOnly, minPurchase, countries, discountKind),
 * ils passent par la même validation que le formulaire. Une suggestion ne s'applique jamais seule : l'admin la prend d'un clic.
 */
export function suggestConditions(extracted: Record<string, unknown> | null | undefined, code: string): ConditionSuggestion {
  const list = extracted && Array.isArray((extracted as { codes?: unknown }).codes) ? (extracted as { codes: unknown[] }).codes : [];
  const wanted = code.trim().toUpperCase();
  const found = list.find((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && typeof (item as { code?: unknown }).code === 'string' && (item as { code: string }).code.trim().toUpperCase() === wanted && wanted !== '');
  if (!found) return NOT_RECORDED;
  const text = typeof found.conditions === 'string' && found.conditions.trim() ? found.conditions.trim().slice(0, 400) : null;
  const values: Partial<CodeConditions> = {};
  for (const key of ['newCustomersOnly', 'minPurchase', 'countries', 'discountKind'] as const) {
    if (found[key] === undefined || found[key] === null) continue;
    const parsed = parseCodeConditions({ [key]: found[key] });
    if (parsed.ok && parsed.value[key] !== null) (values as Record<string, unknown>)[key] = parsed.value[key];
  }
  return { values, text };
}

/** Vrai quand la suggestion a quelque chose à montrer. */
export function hasSuggestion(suggestion: ConditionSuggestion | null | undefined): suggestion is ConditionSuggestion {
  return Boolean(suggestion && (suggestion.text || Object.keys(suggestion.values).length > 0));
}
