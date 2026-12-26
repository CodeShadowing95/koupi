// Les quatre champs « Conditions » du formulaire de code, côté navigateur : textes de formulaire <-> valeurs du serveur.
// « Inconnu » (champ vide) part toujours en nul, jamais en « non ».
import type { CodeConditions } from './code-conditions';

/** Oui / non / inconnu d'une liste déroulante. */
export type Tri = '' | 'yes' | 'no';
export type ConditionFields = { newCustomers: Tri; minPurchase: string; countries: string; discountKind: string };

export const EMPTY_FIELDS: ConditionFields = { newCustomers: '', minPurchase: '', countries: '', discountKind: '' };

export const triOf = (value: boolean | null | undefined): Tri => value === true ? 'yes' : value === false ? 'no' : '';

/** Les champs du formulaire pour les conditions d'un code (rien pour un code sans conditions renseignées). */
export function fieldsOf(conditions: CodeConditions | null | undefined): ConditionFields {
  if (!conditions) return { ...EMPTY_FIELDS };
  return { newCustomers: triOf(conditions.newCustomersOnly), minPurchase: conditions.minPurchase ?? '', countries: (conditions.countries ?? []).join(', '), discountKind: conditions.discountKind ?? '' };
}

/** Les conditions telles que le serveur les attend (il les valide de nouveau avec parseCodeConditions). */
export function conditionsBody(fields: ConditionFields) {
  return {
    newCustomersOnly: fields.newCustomers === 'yes' ? true : fields.newCustomers === 'no' ? false : null,
    minPurchase: fields.minPurchase.trim() || null,
    countries: fields.countries.split(/[\s,;]+/).filter(Boolean),
    discountKind: fields.discountKind || null,
  };
}

/**
 * Ce que l'admin accepte d'un clic sur une suggestion : seulement les valeurs réellement lues, par-dessus les champs.
 * Les champs sans valeur suggérée ne bougent pas.
 */
export function applySuggestion<T extends ConditionFields>(fields: T, suggested: Partial<CodeConditions>): T {
  return {
    ...fields,
    ...(suggested.newCustomersOnly != null ? { newCustomers: triOf(suggested.newCustomersOnly) } : {}),
    ...(suggested.minPurchase ? { minPurchase: suggested.minPurchase } : {}),
    ...(suggested.countries?.length ? { countries: suggested.countries.join(', ') } : {}),
    ...(suggested.discountKind ? { discountKind: suggested.discountKind } : {}),
  };
}
