import { describe, expect, it } from 'vitest';
import { conditionLabels, conditionsFromRow, describeConditionChanges, EMPTY_CONDITIONS, hasConditions, hasSuggestion, suggestConditions, type CodeConditions } from './code-conditions';
import { applySuggestion, conditionsBody, EMPTY_FIELDS, fieldsOf } from './code-conditions-form';

const known = (conditions: Partial<CodeConditions>): { conditions: CodeConditions } => ({ conditions: { ...EMPTY_CONDITIONS, ...conditions } });

describe('conditionLabels', () => {
  it('ne montre rien sans conditions, ni quand tout est inconnu', () => {
    expect(conditionLabels({})).toEqual([]);
    expect(conditionLabels({ conditions: undefined })).toEqual([]);
    expect(conditionLabels(known({}))).toEqual([]);
  });

  it('ne montre rien pour « non » : seul « oui » est une condition à afficher', () => {
    expect(conditionLabels(known({ newCustomersOnly: false }))).toEqual([]);
    expect(conditionLabels(known({ newCustomersOnly: true }))).toEqual(['Nouveaux clients']);
  });

  it('ignore un texte vide et ne double pas « Dès »', () => {
    expect(conditionLabels(known({ minPurchase: '   ' }))).toEqual([]);
    expect(conditionLabels(known({ minPurchase: '30 €' }))).toEqual(['Dès 30 €']);
    expect(conditionLabels(known({ minPurchase: 'Dès 30 €' }))).toEqual(['Dès 30 €']);
  });

  it('nomme les pays en français et résume quand il y en a beaucoup', () => {
    expect(conditionLabels(known({ countries: ['FR'] }))).toEqual(['France']);
    expect(conditionLabels(known({ countries: ['FR', 'BE'] }))).toEqual(['France, Belgique']);
    expect(conditionLabels(known({ countries: [] }))).toEqual([]);
    expect(conditionLabels(known({ countries: ['FR', 'BE', 'CH', 'CA', 'LU'] }))).toEqual(['France, Belgique, Suisse +2']);
  });

  it('garde l’ordre nouveaux clients, achat minimum, pays, type de réduction', () => {
    expect(conditionLabels(known({ newCustomersOnly: true, minPurchase: '30 €', countries: ['FR'], discountKind: 'free_trial' }))).toEqual(['Nouveaux clients', 'Dès 30 €', 'France', 'Essai gratuit']);
  });

  it('n’affiche pas le type « Autre », qui n’apprend rien', () => {
    expect(conditionLabels(known({ discountKind: 'other' }))).toEqual([]);
    expect(conditionLabels(known({ discountKind: 'percent' }))).toEqual(['Pourcentage']);
  });
});

describe('lecture des conditions', () => {
  it('garde nul pour tout ce qui manque et distingue false de nul', () => {
    expect(conditionsFromRow({})).toEqual(EMPTY_CONDITIONS);
    expect(conditionsFromRow({ newCustomersOnly: false, minPurchase: '  ', countries: [], discountKind: null })).toEqual({ ...EMPTY_CONDITIONS, newCustomersOnly: false });
    expect(hasConditions(EMPTY_CONDITIONS)).toBe(false);
    expect(hasConditions({ ...EMPTY_CONDITIONS, newCustomersOnly: false })).toBe(true);
    expect(hasConditions(undefined)).toBe(false);
  });

  it('décrit les changements pour l’historique, et rien quand rien ne change', () => {
    expect(describeConditionChanges(EMPTY_CONDITIONS, EMPTY_CONDITIONS)).toBeNull();
    expect(describeConditionChanges(EMPTY_CONDITIONS, { ...EMPTY_CONDITIONS, newCustomersOnly: true, countries: ['FR'] })).toBe('Conditions : nouveaux clients inconnu → oui ; pays inconnu → FR.');
    expect(describeConditionChanges({ ...EMPTY_CONDITIONS, newCustomersOnly: true }, { ...EMPTY_CONDITIONS, newCustomersOnly: false })).toBe('Conditions : nouveaux clients oui → non.');
  });
});

describe('suggestions de l’IA', () => {
  const extracted = { codes: [{ code: 'MERCI20', conditions: 'Nouveaux clients, 3 mois', discount: '-20 %' }, { code: 'AUTRE', conditions: '' }], calls: [] };

  it('reprend la phrase lue par l’IA sans la convertir en champs devinés', () => {
    const suggestion = suggestConditions(extracted, 'merci20');
    expect(suggestion).toEqual({ values: {}, text: 'Nouveaux clients, 3 mois' });
    expect(hasSuggestion(suggestion)).toBe(true);
  });

  it('ne propose rien sans extraction, sans le bon code ou avec une phrase vide', () => {
    expect(hasSuggestion(suggestConditions(null, 'MERCI20'))).toBe(false);
    expect(hasSuggestion(suggestConditions({}, 'MERCI20'))).toBe(false);
    expect(hasSuggestion(suggestConditions(extracted, 'INCONNU'))).toBe(false);
    expect(hasSuggestion(suggestConditions(extracted, 'AUTRE'))).toBe(false);
    expect(hasSuggestion(suggestConditions({ codes: [{ code: '', conditions: 'x' }] }, ''))).toBe(false);
  });

  it('accepte des champs structurés valides et écarte les invalides', () => {
    const structured = { codes: [{ code: 'X', newCustomersOnly: true, minPurchase: '30 €', countries: ['fr'], discountKind: 'gratuit' }] };
    expect(suggestConditions(structured, 'X').values).toEqual({ newCustomersOnly: true, minPurchase: '30 €', countries: ['FR'] });
  });

  it('ne remplit le formulaire que par applySuggestion (le clic), champs non suggérés intacts', () => {
    const fields = fieldsOf(null);
    expect(fields).toEqual(EMPTY_FIELDS);
    const suggestion = suggestConditions({ codes: [{ code: 'X', newCustomersOnly: false }] }, 'X');
    expect(fields).toEqual(EMPTY_FIELDS); // lire la suggestion ne change rien
    expect(applySuggestion({ ...EMPTY_FIELDS, minPurchase: '10 €' }, suggestion.values)).toEqual({ ...EMPTY_FIELDS, minPurchase: '10 €', newCustomers: 'no' });
    expect(applySuggestion(fields, {})).toEqual(EMPTY_FIELDS);
  });
});

describe('champs du formulaire', () => {
  it('envoie « inconnu » en nul et « non » en false', () => {
    expect(conditionsBody(EMPTY_FIELDS)).toEqual({ newCustomersOnly: null, minPurchase: null, countries: [], discountKind: null });
    expect(conditionsBody({ newCustomers: 'no', minPurchase: ' 30 € ', countries: 'fr, be;ch', discountKind: 'percent' })).toEqual({ newCustomersOnly: false, minPurchase: '30 €', countries: ['fr', 'be', 'ch'], discountKind: 'percent' });
  });

  it('relit les conditions d’un code dans les champs', () => {
    expect(fieldsOf({ newCustomersOnly: false, minPurchase: '30 €', countries: ['FR', 'BE'], discountKind: 'amount' })).toEqual({ newCustomers: 'no', minPurchase: '30 €', countries: 'FR, BE', discountKind: 'amount' });
  });
});
