import { describe, expect, it } from 'vitest';
import { adminExpiry, expiryOf, isExpired, isValidDay, splitExpired, studioExpiry, todayInParis } from './code-expiry';

const now = new Date('2026-11-02T10:00:00Z');

describe('todayInParis', () => {
  it('prend le jour à Paris, pas en UTC', () => {
    expect(todayInParis(new Date('2026-11-02T23:30:00Z'))).toBe('2026-11-03');
  });
});

describe('isValidDay', () => {
  it('refuse les dates impossibles ou mal écrites', () => {
    expect(isValidDay('2026-12-31')).toBe(true);
    expect(isValidDay('2026-02-31')).toBe(false);
    expect(isValidDay('31/12/2026')).toBe(false);
  });
});

describe('expiryOf', () => {
  it('ne dit rien sans date', () => {
    expect(expiryOf(null, now)).toEqual({ state: 'none' });
    expect(expiryOf('n’importe quoi', now)).toEqual({ state: 'none' });
  });
  it('affiche la date quand elle est loin', () => {
    expect(expiryOf('2026-12-31', now)).toMatchObject({ state: 'later', label: 'Valable jusqu’au 31 déc. 2026' });
  });
  it('prévient quand elle approche', () => {
    expect(expiryOf('2026-11-05', now)).toMatchObject({ state: 'soon', daysLeft: 3, label: 'Expire dans 3 jours' });
    expect(expiryOf('2026-11-03', now)).toMatchObject({ label: 'Expire dans 1 jour' });
    expect(expiryOf('2026-11-02', now)).toMatchObject({ state: 'today', label: 'Expire aujourd’hui' });
  });
  it('signale une date passée', () => {
    expect(expiryOf('2026-11-01', now)).toMatchObject({ state: 'expired' });
  });
});

describe('studioExpiry', () => {
  it('tient en quelques mots, alerte seulement quand la fin approche', () => {
    expect(studioExpiry(null, now)).toBeNull();
    expect(studioExpiry('2026-12-31', now)).toEqual({ text: 'jusqu’au 31 déc. 2026', title: 'Valable jusqu’au 31 déc. 2026', warn: false });
    expect(studioExpiry('2026-11-05', now)).toMatchObject({ text: 'expire dans 3 j', warn: true });
    expect(studioExpiry('2026-11-02', now)).toMatchObject({ text: 'expire aujourd’hui', warn: true });
    expect(studioExpiry('2026-11-01', now)).toMatchObject({ text: 'date de fin passée', warn: true });
  });
});

describe('adminExpiry', () => {
  const now = new Date('2026-11-05T10:00:00Z');
  it('signale les codes qui expirent dans les 14 jours, ou déjà expirés', () => {
    expect(adminExpiry('2026-11-05', now)).toBe('soon');
    expect(adminExpiry('2026-11-19', now)).toBe('soon');
    expect(adminExpiry('2026-11-20', now)).toBeNull();
    expect(adminExpiry('2026-11-04', now)).toBe('expired');
    expect(adminExpiry(null, now)).toBeNull();
  });
});

describe('isExpired', () => {
  it('compte un code comme expiré dès le lendemain de sa date de fin, selon l’heure de Paris', () => {
    expect(isExpired('2026-11-01', now)).toBe(true);
    expect(isExpired('2026-11-02', now)).toBe(false);
    expect(isExpired('2026-12-31', now)).toBe(false);
  });
  it('un code sans date, ou avec une date invalide, n’expire jamais', () => {
    expect(isExpired(null, now)).toBe(false);
    expect(isExpired(undefined, now)).toBe(false);
    expect(isExpired('2026-02-31', now)).toBe(false);
  });
  it('bascule à minuit à Paris, pas à minuit UTC', () => {
    // 23h30 UTC le 2 novembre = 0h30 à Paris le 3 : le code du 2 novembre est expiré.
    expect(isExpired('2026-11-02', new Date('2026-11-02T23:30:00Z'))).toBe(true);
    expect(isExpired('2026-11-02', new Date('2026-11-02T22:30:00Z'))).toBe(false);
  });
});

describe('isExpired autour des changements d’heure', () => {
  it('fin mars (passage à l’heure d’été, UTC+2 dès le 29 mars 2026)', () => {
    // 22h30 UTC le 28 mars = 23h30 à Paris (heure d'hiver) : le 28 n'est pas fini.
    expect(isExpired('2026-03-28', new Date('2026-03-28T22:30:00Z'))).toBe(false);
    // 23h30 UTC le 28 mars = 0h30 à Paris le 29 : le 28 est fini.
    expect(isExpired('2026-03-28', new Date('2026-03-28T23:30:00Z'))).toBe(true);
    // 22h30 UTC le 29 mars = 0h30 à Paris le 30 (heure d'été) : le 29 est fini.
    expect(isExpired('2026-03-29', new Date('2026-03-29T22:30:00Z'))).toBe(true);
    expect(isExpired('2026-03-29', new Date('2026-03-29T21:30:00Z'))).toBe(false);
  });
  it('fin octobre (retour à l’heure d’hiver, UTC+1 dès le 25 octobre 2026)', () => {
    // 22h30 UTC le 24 octobre = 0h30 à Paris le 25 (heure d'été) : le 24 est fini.
    expect(isExpired('2026-10-24', new Date('2026-10-24T22:30:00Z'))).toBe(true);
    expect(isExpired('2026-10-24', new Date('2026-10-24T21:30:00Z'))).toBe(false);
    // Le 25 dure 25 h : à 23h30 UTC le 25 il est 0h30 le 26 à Paris, mais à 22h30 UTC il est 23h30, pas fini.
    expect(isExpired('2026-10-25', new Date('2026-10-25T22:30:00Z'))).toBe(false);
    expect(isExpired('2026-10-25', new Date('2026-10-25T23:30:00Z'))).toBe(true);
  });
});

describe('splitExpired', () => {
  const list = [
    { id: 'a', expiresOn: null },
    { id: 'b', expiresOn: '2026-10-01' },
    { id: 'c', expiresOn: '2026-12-01' },
    { id: 'd', expiresOn: '2026-10-20' },
  ];
  it('met les codes expirés à part, les plus récemment terminés d’abord, sans toucher à l’ordre des autres', () => {
    const { active, expired } = splitExpired(list, now);
    expect(active.map(code => code.id)).toEqual(['a', 'c']);
    expect(expired.map(code => code.id)).toEqual(['d', 'b']);
  });
  it('ne perd aucun code', () => {
    const { active, expired } = splitExpired(list, now);
    expect(active.length + expired.length).toBe(list.length);
  });
});
