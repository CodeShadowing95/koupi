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
