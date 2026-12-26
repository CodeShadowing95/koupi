import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMIT, encodeCursor, MAX_LIMIT, paginate, parseCursor, parseLimit } from './params';

describe('limit', () => {
  it('vaut 20 par défaut et accepte de 1 à 50', () => {
    expect(parseLimit(null)).toEqual({ ok: true, value: DEFAULT_LIMIT });
    expect(parseLimit('1')).toEqual({ ok: true, value: 1 });
    expect(parseLimit(String(MAX_LIMIT))).toEqual({ ok: true, value: MAX_LIMIT });
  });
  it('refuse le reste', () => {
    for (const bad of ['0', '51', '-1', '1.5', 'abc', '1e1', '0010000']) expect(parseLimit(bad).ok, bad).toBe(false);
  });
});

describe('cursor', () => {
  it('repart du début sans curseur et relit celui qu’il a donné', () => {
    expect(parseCursor(null)).toEqual({ ok: true, value: 0 });
    expect(parseCursor(encodeCursor(40))).toEqual({ ok: true, value: 40 });
  });
  it('refuse un curseur fabriqué', () => {
    for (const bad of ['zzz', Buffer.from('o:-1').toString('base64url'), Buffer.from('x:5').toString('base64url'), Buffer.from('o:9999999').toString('base64url')]) expect(parseCursor(bad).ok, bad).toBe(false);
  });
});

describe('paginate', () => {
  it('coupe la liste et donne le curseur de la suite, null à la fin', () => {
    const first = paginate([1, 2, 3, 4, 5], 2, 0);
    expect(first.data).toEqual([1, 2]);
    const second = paginate([1, 2, 3, 4, 5], 2, 2);
    expect(second.data).toEqual([3, 4]);
    expect(parseCursor(first.nextCursor)).toEqual({ ok: true, value: 2 });
    expect(paginate([1, 2, 3, 4, 5], 2, 4)).toEqual({ data: [5], nextCursor: null });
    expect(paginate([1, 2], 2, 0).nextCursor).toBeNull();
  });
});
