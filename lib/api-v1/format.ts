// Objets publics de l'API v1, construits depuis le catalogue du site (publicCatalog : univers visibles, codes visibles).
// Chaque champ est choisi un par un : un nouveau champ du catalogue n'apparaît jamais ici sans qu'on l'ajoute exprès.
// Jamais d'e-mail, d'IP hachée, de note interne, de coût d'IA, de compteur privé, ni de code en attente ou rejeté.
import { codeBadge } from '../code-badge';
import { hasConditions, type DiscountKind } from '../code-conditions';
import { expiryOf } from '../code-expiry';
import { isPublic, type Catalog, type Code, type Tool } from '../data';
import { routes } from '../routes';
import { sourcePlatform } from '../source-platform';

export type PublicCoupon = {
  id: string;
  /** Le code à taper, null pour une offre qui se prend par son lien. */
  code: string | null;
  /** Lien de l'offre donné par le créateur, null s'il n'y en a pas. */
  offerUrl: string | null;
  discount: string;
  tool: { slug: string; name: string; website: string | null; url: string };
  /** null pour un code trouvé par Merkod, sans créateur. */
  creator: { slug: string; name: string; level: 'checked' | 'verified' | null; url: string } | null;
  status: 'verified' | 'to_test';
  /** Libellé du badge du site (« Testé au paiement », « À tester »…), sans date. */
  statusLabel: string;
  /** Date du dernier contrôle de la source par Merkod (codes.lastTestedAt, aussi mise à jour par les re-tests) : null quand elle est inconnue. */
  sourceVerifiedAt: string | null;
  /** Date du test jusqu'au paiement (la réduction s'appliquait), null si Merkod ne l'a pas fait. */
  paymentTestedAt: string | null;
  /** Date de fin AAAA-MM-JJ donnée par le créateur, null s'il n'en a pas donné. */
  expiresOn: string | null;
  expired: boolean;
  source: { url: string; title: string; platform: string | null; podcast: string | null };
  /** « creator » : donné par un créateur ; « merkod » : trouvé par Merkod, sans créateur. */
  origin: 'creator' | 'merkod';
  /** Conditions de l'offre. null = inconnues (aucune condition renseignée), pas « sans condition ». Dans l'objet, chaque champ null est inconnu ; newCustomersOnly false veut dire « non ». */
  conditions: { newCustomersOnly: boolean | null; minPurchase: string | null; countries: string[] | null; discountKind: DiscountKind | null } | null;
  /** Page Merkod où le coupon est présenté. */
  url: string;
};

export type PublicTool = {
  slug: string; name: string; category: { slug: string; name: string } | null; website: string; description: string;
  codeCount: number; url: string;
};
export type PublicCreator = {
  slug: string; name: string; level: 'checked' | 'verified' | null; codeCount: number; tools: { slug: string; name: string }[]; url: string;
};

export type Context = { catalog: Catalog; baseUrl: string; now: Date };

const absolute = (ctx: Context, path: string) => `${ctx.baseUrl}${path}`;

function websiteOf(tool: Tool | undefined): string | null {
  return tool?.website?.trim() || null;
}

export function toCoupon(code: Code, ctx: Context): PublicCoupon {
  const tool = ctx.catalog.tools.find(item => item.slug === code.toolSlug);
  const verified = code.status === 'verified';
  const platform = sourcePlatform(code.source);
  return {
    id: code.id,
    code: code.code?.trim() || null,
    offerUrl: code.creatorLink || null,
    discount: code.discount,
    tool: { slug: code.toolSlug, name: code.tool, website: websiteOf(tool), url: absolute(ctx, routes.tool(code.toolSlug)) },
    creator: code.creatorSlug && !code.foundByMerkod
      ? { slug: code.creatorSlug, name: code.creator, level: code.creatorLevel ?? null, url: absolute(ctx, routes.creator(code.creatorSlug)) }
      : null,
    status: verified ? 'verified' : 'to_test',
    statusLabel: codeBadge(code, { withDate: false, now: ctx.now }).label,
    sourceVerifiedAt: verified ? code.lastTestedAt : null,
    paymentTestedAt: verified ? code.paymentTestedAt : null,
    expiresOn: code.expiresOn,
    expired: expiryOf(code.expiresOn, ctx.now).state === 'expired',
    source: { url: code.source, title: code.sourceTitle, platform, podcast: code.podcast ?? null },
    origin: code.foundByMerkod ? 'merkod' : 'creator',
    conditions: code.conditions && hasConditions(code.conditions) ? { ...code.conditions } : null,
    url: absolute(ctx, routes.tool(code.toolSlug)),
  };
}

export function toTool(tool: Tool, ctx: Context): PublicTool {
  const category = ctx.catalog.categories.find(item => item.name === tool.category);
  return {
    slug: tool.slug, name: tool.name, category: category ? { slug: category.slug, name: category.name } : null,
    website: tool.website, description: tool.description, codeCount: tool.codes, url: absolute(ctx, routes.tool(tool.slug)),
  };
}

/** Les coupons visibles du site : vérifiés ou à tester, des univers montrés. */
export function publicCodes(catalog: Catalog): Code[] {
  return catalog.codes.filter(isPublic);
}

/** Créateurs qui ont au moins un code visible, le plus de codes d'abord. */
export function buildCreators(ctx: Context): PublicCreator[] {
  const bySlug = new Map<string, Code[]>();
  for (const code of publicCodes(ctx.catalog)) if (code.creatorSlug && !code.foundByMerkod) bySlug.set(code.creatorSlug, [...(bySlug.get(code.creatorSlug) ?? []), code]);
  return [...bySlug].map(([slug, own]) => ({
    slug, name: own[0].creator, level: own.find(code => code.creatorLevel)?.creatorLevel ?? null, codeCount: own.length,
    tools: [...new Map(own.map(code => [code.toolSlug, { slug: code.toolSlug, name: code.tool }])).values()],
    url: absolute(ctx, routes.creator(slug)),
  })).sort((a, b) => b.codeCount - a.codeCount || a.name.localeCompare(b.name, 'fr'));
}
