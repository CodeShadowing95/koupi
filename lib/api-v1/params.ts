// Lecture des paramètres de liste de l'API publique : limite et curseur. Le curseur est opaque pour les clients.
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 50;
const MAX_OFFSET = 100_000;

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

export function parseLimit(raw: string | null): Parsed<number> {
  if (raw === null || raw === '') return { ok: true, value: DEFAULT_LIMIT };
  if (!/^\d{1,3}$/.test(raw)) return { ok: false, message: `limit doit être un entier entre 1 et ${MAX_LIMIT}.` };
  const value = Number(raw);
  if (value < 1 || value > MAX_LIMIT) return { ok: false, message: `limit doit être un entier entre 1 et ${MAX_LIMIT}.` };
  return { ok: true, value };
}

export function encodeCursor(offset: number): string {
  return Buffer.from(`o:${offset}`).toString('base64url');
}

export function parseCursor(raw: string | null): Parsed<number> {
  if (raw === null || raw === '') return { ok: true, value: 0 };
  const match = /^o:(\d{1,6})$/.exec(Buffer.from(raw.slice(0, 40), 'base64url').toString());
  const offset = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(offset) || offset > MAX_OFFSET) return { ok: false, message: 'cursor est invalide : reprends la valeur nextCursor de la réponse précédente.' };
  return { ok: true, value: offset };
}

export type Page<T> = { data: T[]; nextCursor: string | null };

export function paginate<T>(items: T[], limit: number, offset: number): Page<T> {
  const end = offset + limit;
  return { data: items.slice(offset, end), nextCursor: end < items.length ? encodeCursor(end) : null };
}
