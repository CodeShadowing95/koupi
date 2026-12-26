// Traitement des routes de l'API publique v1 : des fonctions pures du catalogue vers une réponse, testées sans HTTP.
// Elles réutilisent la recherche du site (lib/data.ts, lib/fuzzy-search.ts) : aucune règle de classement n'est dupliquée.
import { searchCodes, searchCreators, searchTools, type Code } from '../data';
import { fail, ok, type ApiResult } from './errors';
import { buildCreators, publicCodes, toCoupon, toTool, type Context, type PublicCreator } from './format';
import { paginate, parseCursor, parseLimit, type Parsed } from './params';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,99}$/i;
const SEARCH_TYPES = ['tool', 'creator', 'coupon'] as const;
const MAX_QUERY = 100;

const invalid = (message: string) => fail(400, 'invalid_parameter', message);

function pageParams(params: URLSearchParams): Parsed<{ limit: number; offset: number }> {
  const limit = parseLimit(params.get('limit'));
  if (!limit.ok) return limit;
  const cursor = parseCursor(params.get('cursor'));
  if (!cursor.ok) return cursor;
  return { ok: true, value: { limit: limit.value, offset: cursor.value } };
}

/** Texte de recherche : rogné, 100 caractères au plus. */
function queryOf(params: URLSearchParams): Parsed<string> {
  const q = (params.get('q') ?? '').trim();
  return q.length > MAX_QUERY ? { ok: false, message: `q ne peut pas dépasser ${MAX_QUERY} caractères.` } : { ok: true, value: q };
}

/** Catégorie demandée : son nom, ou null si le paramètre est absent. Une catégorie inconnue est une erreur. */
function categoryOf(params: URLSearchParams, ctx: Context): Parsed<string | null> {
  const slug = params.get('category');
  if (!slug) return { ok: true, value: null };
  const category = ctx.catalog.categories.find(item => item.slug === slug);
  return category ? { ok: true, value: category.name } : { ok: false, message: 'category est inconnue.' };
}

export function searchHandler(params: URLSearchParams, ctx: Context): ApiResult {
  const page = pageParams(params); if (!page.ok) return invalid(page.message);
  const q = queryOf(params); if (!q.ok) return invalid(q.message);
  const category = categoryOf(params, ctx); if (!category.ok) return invalid(category.message);
  const typeParam = params.get('type');
  if (typeParam && !(SEARCH_TYPES as readonly string[]).includes(typeParam)) return invalid(`type doit valoir ${SEARCH_TYPES.join(', ')}.`);
  const wanted = typeParam ? [typeParam] : [...SEARCH_TYPES];

  const { catalog } = ctx;
  const toolCategory = new Map(catalog.tools.map(tool => [tool.slug, tool.category]));
  const inCategory = (toolSlug: string) => !category.value || toolCategory.get(toolSlug) === category.value;
  const results: Record<string, unknown>[] = [];
  if (wanted.includes('tool')) {
    const tools = (q.value ? searchTools(catalog.tools, q.value) : catalog.tools).filter(tool => !category.value || tool.category === category.value);
    results.push(...tools.map(tool => ({ type: 'tool', ...toTool(tool, ctx) })));
  }
  if (wanted.includes('creator')) {
    const creators = buildCreators(ctx).filter(creator => creator.tools.some(tool => inCategory(tool.slug)));
    results.push(...(q.value ? searchCreators(creators, q.value) : creators).map(creator => ({ type: 'creator', ...creator })));
  }
  if (wanted.includes('coupon')) {
    const codes: Code[] = q.value ? searchCodes(catalog.codes, catalog.tools, q.value) : publicCodes(catalog);
    results.push(...codes.filter(code => inCategory(code.toolSlug)).map(code => ({ type: 'coupon', ...toCoupon(code, ctx) })));
  }
  return ok(paginate(results, page.value.limit, page.value.offset));
}

export function couponHandler(id: string, ctx: Context): ApiResult {
  if (!uuidPattern.test(id)) return invalid('id doit être un identifiant de coupon (UUID).');
  const code = publicCodes(ctx.catalog).find(item => item.id === id.toLowerCase());
  return code ? ok({ data: toCoupon(code, ctx) }) : fail(404, 'not_found', 'Coupon introuvable.');
}

export function toolsHandler(params: URLSearchParams, ctx: Context): ApiResult {
  const page = pageParams(params); if (!page.ok) return invalid(page.message);
  const category = categoryOf(params, ctx); if (!category.ok) return invalid(category.message);
  const tools = ctx.catalog.tools.filter(tool => !category.value || tool.category === category.value);
  return ok(paginate(tools.map(tool => toTool(tool, ctx)), page.value.limit, page.value.offset));
}

export function toolHandler(slug: string, ctx: Context): ApiResult {
  if (!slugPattern.test(slug)) return fail(404, 'not_found', 'Outil introuvable.');
  const tool = ctx.catalog.tools.find(item => item.slug === slug);
  if (!tool) return fail(404, 'not_found', 'Outil introuvable.');
  const coupons = publicCodes(ctx.catalog).filter(code => code.toolSlug === slug).map(code => toCoupon(code, ctx));
  return ok({ data: { ...toTool(tool, ctx), coupons } });
}

export function creatorsHandler(params: URLSearchParams, ctx: Context): ApiResult {
  const page = pageParams(params); if (!page.ok) return invalid(page.message);
  const creators: PublicCreator[] = buildCreators(ctx);
  return ok(paginate(creators, page.value.limit, page.value.offset));
}

export function creatorHandler(slug: string, ctx: Context): ApiResult {
  if (!slugPattern.test(slug)) return fail(404, 'not_found', 'Créateur introuvable.');
  const creator = buildCreators(ctx).find(item => item.slug === slug);
  if (!creator) return fail(404, 'not_found', 'Créateur introuvable.');
  const coupons = publicCodes(ctx.catalog).filter(code => code.creatorSlug === slug && !code.foundByMerkod).map(code => toCoupon(code, ctx));
  return ok({ data: { ...creator, coupons } });
}
