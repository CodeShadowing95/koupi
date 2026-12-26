// Tests de contrat de l'API publique v1 : vraies migrations sur PGlite, vrai chargement du catalogue (loadCatalog + publicCatalog),
// puis les routes appelées comme le fait Next, avec de vraies requêtes.
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import * as schema from '@/db/schema';
import { loadCatalog } from '../catalog-db';
import { codeBadge } from '../code-badge';
import { publicCatalog } from '../universes';
import { couponHandler, creatorHandler, creatorsHandler, searchHandler, toolHandler, toolsHandler } from './handlers';
import { openApiDocument } from './openapi';
import { preflight, serve, type ApiDeps } from './serve';

const NOW = new Date('2026-12-26T10:00:00Z');
const BASE = 'https://merkod.test';
let db: Db;
const ids: Record<string, string> = {};

const deps = (overrides: Partial<ApiDeps> = {}): ApiDeps => ({
  getDb: () => db,
  getCatalog: async () => publicCatalog(await loadCatalog(db)),
  salt: () => 'test-salt',
  baseUrl: () => BASE,
  now: () => NOW,
  ...overrides,
});

let ipCounter = 0;
const freshIp = () => `10.0.0.${++ipCounter}`;
const get = (path: string, ip = freshIp()) => new Request(`${BASE}${path}`, { headers: { 'x-forwarded-for': ip } });

type Handler = Parameters<typeof serve>[1];
async function call(path: string, handler: Handler, options: Partial<ApiDeps> = {}, ip?: string) {
  const response = await serve(get(path, ip), handler, deps(options));
  return { response, body: await response.json() as any };
}
const search = (query: string) => call(`/api/v1/search${query}`, ctx => searchHandler(new URL(`${BASE}/api/v1/search${query}`).searchParams, ctx));

beforeAll(async () => {
  const pglite = drizzle(new PGlite(), { schema });
  await migrate(pglite, { migrationsFolder: 'db/migrations' });
  db = pglite as unknown as Db;

  // L'univers « mode » existe déjà (migration) et reste caché : on s'en assure.
  await db.update(schema.universes).set({ visible: false }).where(eq(schema.universes.slug, 'mode'));
  await db.insert(schema.categoryFamilies).values([{ slug: 'reseau', name: 'Réseau' }, { slug: 'habits', name: 'Habits', universeSlug: 'mode' }]);
  await db.insert(schema.categories).values([
    { slug: 'vpn', name: 'VPN et sécurité', familySlug: 'reseau' }, { slug: 'design', name: 'Design', familySlug: 'reseau' },
    { slug: 'vetements', name: 'Vêtements', familySlug: 'habits' },
  ]);
  const tools = await db.insert(schema.tools).values([
    { slug: 'nordvpn', name: 'NordVPN', categorySlug: 'vpn', website: 'https://nordvpn.com', description: 'Un VPN.' },
    { slug: 'canva', name: 'Canva', categorySlug: 'design', website: 'https://canva.com' },
    { slug: 'notion', name: 'Notion', categorySlug: 'design', website: 'https://notion.so' },
    { slug: 'boutique-mode', name: 'Boutique Mode', categorySlug: 'vetements', website: 'https://mode.example' },
  ]).returning();
  const tool = (slug: string) => tools.find(row => row.slug === slug)!.id;
  const creators = await db.insert(schema.creators).values([
    { slug: 'alice', name: 'Alice' }, { slug: 'bob', name: 'Bob' }, { slug: 'carol', name: 'Carol' },
    { slug: 'trouve-par-merkod', name: 'Trouvé par Merkod' },
  ]).returning();
  const creator = (slug: string) => creators.find(row => row.slug === slug)!.id;
  await db.insert(schema.creatorAccounts).values({ creatorId: creator('alice'), platform: 'youtube', externalId: 'UC1', handle: '@alice', url: 'https://youtube.com/@alice', platformVerified: true });

  const base = { sourceUrl: 'https://www.youtube.com/watch?v=abc', sourceTitle: 'Ma vidéo', note: 'NOTE INTERNE SECRETE', votesUp: 7, votesDown: 1 };
  const rows = await db.insert(schema.codes).values([
    { ...base, toolId: tool('nordvpn'), creatorId: creator('alice'), code: 'ALICE20', discount: '-20 %', status: 'verified', lastTestedAt: new Date('2026-12-01T10:00:00Z'), paymentTestedAt: new Date('2026-12-02T10:00:00Z'), origin: 'ai_web' },
    { ...base, toolId: tool('nordvpn'), creatorId: creator('bob'), code: 'BOBTEST', discount: '-10 %', status: 'to_test', lastTestedAt: new Date('2026-11-01T10:00:00Z') },
    { ...base, toolId: tool('nordvpn'), creatorId: creator('bob'), code: 'PENDINGONLY', discount: '-5 %', status: 'pending' },
    { ...base, toolId: tool('nordvpn'), creatorId: creator('bob'), code: 'REJECTEDONE', discount: '-5 %', status: 'rejected' },
    { ...base, toolId: tool('nordvpn'), creatorId: creator('bob'), code: 'ARCHIVEDONE', discount: '-5 %', status: 'verified', archivedAt: new Date() },
    { ...base, toolId: tool('nordvpn'), creatorId: creator('bob'), code: 'OLDCODE', discount: '-1 €', status: 'verified', expiresOn: '2026-01-01' },
    { ...base, toolId: tool('canva'), creatorId: creator('bob'), code: null, creatorLink: 'https://try.canva.test/bob', discount: '30 jours offerts', status: 'to_test', sourceUrl: 'https://podcasts.apple.com/fr/podcast/x/id1?i=2' },
    { ...base, toolId: tool('canva'), creatorId: creator('trouve-par-merkod'), code: 'MERKODFOUND', discount: '-15 %', status: 'verified', origin: 'manual' },
    { ...base, toolId: tool('notion'), creatorId: creator('carol'), code: 'CAROLPENDING', discount: '-50 %', status: 'pending' },
    { ...base, toolId: tool('boutique-mode'), creatorId: creator('alice'), code: 'HIDDENUNIVERSE', discount: '-40 %', status: 'verified' },
  ]).returning();
  for (const row of rows) ids[row.code ?? 'link'] = row.id;
}, 120_000); // Migrations PGlite : lentes sur une machine chargée.

const FORBIDDEN_KEYS = ['note', 'email', 'ip', 'ipHash', 'votes', 'success', 'cost', 'votesUp', 'votesDown', 'submissionId', 'archivedAt', 'importKey', 'lastTestedAt', 'claimCode'];
const walk = (value: unknown, visit: (key: string) => void) => {
  if (Array.isArray(value)) value.forEach(item => walk(item, visit));
  else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) { visit(key); walk(inner, visit); }
};

describe('forme des réponses', () => {
  it('donne un coupon complet, avec exactement les champs documentés', async () => {
    const { response, body } = await call(`/api/v1/coupons/${ids.ALICE20}`, ctx => couponHandler(ids.ALICE20, ctx));
    expect(response.status).toBe(200);
    expect(body.data).toEqual({
      id: ids.ALICE20, code: 'ALICE20', offerUrl: null, discount: '-20 %',
      tool: { slug: 'nordvpn', name: 'NordVPN', website: 'https://nordvpn.com', url: `${BASE}/tools/nordvpn` },
      creator: { slug: 'alice', name: 'Alice', level: 'checked', url: `${BASE}/@alice` },
      status: 'verified', statusLabel: codeBadge({ status: 'verified', lastTestedAt: 'x', paymentTestedAt: 'y' }, { withDate: false }).label,
      sourceVerifiedAt: '2026-12-01T10:00:00.000Z', paymentTestedAt: '2026-12-02T10:00:00.000Z', expiresOn: null, expired: false,
      source: { url: 'https://www.youtube.com/watch?v=abc', title: 'Ma vidéo', platform: 'youtube', podcast: null },
      origin: 'creator', conditions: null, url: `${BASE}/tools/nordvpn`,
    });
  });

  it('rend une offre par lien sans code, avec le lien tel quel', async () => {
    const { body } = await call(`/api/v1/coupons/${ids.link}`, ctx => couponHandler(ids.link, ctx));
    expect(body.data).toMatchObject({ code: null, offerUrl: 'https://try.canva.test/bob', status: 'to_test', sourceVerifiedAt: null, paymentTestedAt: null, source: { platform: 'podcast' } });
  });

  it('un code trouvé par Merkod n’a pas de créateur', async () => {
    const { body } = await call(`/api/v1/coupons/${ids.MERKODFOUND}`, ctx => couponHandler(ids.MERKODFOUND, ctx));
    expect(body.data).toMatchObject({ creator: null, origin: 'merkod' });
  });

  it('dit quand la date de fin est passée', async () => {
    const { body } = await call(`/api/v1/coupons/${ids.OLDCODE}`, ctx => couponHandler(ids.OLDCODE, ctx));
    expect(body.data).toMatchObject({ expired: true, expiresOn: '2026-01-01', statusLabel: 'Peut-être expiré' });
  });

  it('liste les outils et le détail d’un outil avec ses seuls coupons visibles', async () => {
    const list = await call('/api/v1/tools', ctx => toolsHandler(new URLSearchParams(), ctx));
    expect(list.body.data.map((tool: any) => tool.slug).sort()).toEqual(['canva', 'nordvpn']);
    expect(list.body.nextCursor).toBeNull();
    expect(list.body.data.find((tool: any) => tool.slug === 'nordvpn')).toEqual({
      slug: 'nordvpn', name: 'NordVPN', category: { slug: 'vpn', name: 'VPN et sécurité' }, website: 'https://nordvpn.com', description: 'Un VPN.', codeCount: 3, url: `${BASE}/tools/nordvpn`,
    });
    const detail = await call('/api/v1/tools/nordvpn', ctx => toolHandler('nordvpn', ctx));
    expect(detail.body.data.coupons.map((coupon: any) => coupon.code).sort()).toEqual(['ALICE20', 'BOBTEST', 'OLDCODE']);
  });

  it('liste les créateurs qui ont un code visible, sans le créateur réservé de Merkod', async () => {
    const list = await call('/api/v1/creators', ctx => creatorsHandler(new URLSearchParams(), ctx));
    expect(list.body.data.map((creator: any) => creator.slug)).toEqual(['bob', 'alice']);
    expect(list.body.data[1]).toEqual({ slug: 'alice', name: 'Alice', level: 'checked', codeCount: 1, tools: [{ slug: 'nordvpn', name: 'NordVPN' }], url: `${BASE}/@alice` });
    const detail = await call('/api/v1/creators/bob', ctx => creatorHandler('bob', ctx));
    expect(detail.body.data.coupons.map((coupon: any) => coupon.code ?? 'lien').sort()).toEqual(['BOBTEST', 'OLDCODE', 'lien']);
  });
});

describe('ce que l’API ne montre jamais', () => {
  const everything = async () => {
    const paths: [string, Handler][] = [
      ['/api/v1/search?limit=50', ctx => searchHandler(new URLSearchParams('limit=50'), ctx)],
      ['/api/v1/tools/nordvpn', ctx => toolHandler('nordvpn', ctx)],
      ['/api/v1/tools/canva', ctx => toolHandler('canva', ctx)],
      ['/api/v1/creators/alice', ctx => creatorHandler('alice', ctx)],
      ['/api/v1/creators/bob', ctx => creatorHandler('bob', ctx)],
    ];
    return Promise.all(paths.map(async ([path, handler]) => (await call(path, handler)).body));
  };

  it('aucun champ privé, nulle part', async () => {
    for (const body of await everything()) walk(body, key => expect(FORBIDDEN_KEYS).not.toContain(key));
    expect(JSON.stringify(await everything())).not.toContain('NOTE INTERNE SECRETE');
  });

  it('ni code en attente, rejeté, archivé, ni univers caché', async () => {
    const text = JSON.stringify(await everything());
    for (const hidden of ['PENDINGONLY', 'REJECTEDONE', 'ARCHIVEDONE', 'CAROLPENDING', 'HIDDENUNIVERSE', 'boutique-mode', 'carol', 'trouve-par-merkod']) expect(text).not.toContain(hidden);
    for (const hidden of ['PENDINGONLY', 'REJECTEDONE', 'ARCHIVEDONE', 'CAROLPENDING', 'HIDDENUNIVERSE']) {
      expect((await call(`/api/v1/coupons/${ids[hidden]}`, ctx => couponHandler(ids[hidden], ctx))).response.status).toBe(404);
    }
    expect((await call('/api/v1/tools/boutique-mode', ctx => toolHandler('boutique-mode', ctx))).response.status).toBe(404);
    expect((await call('/api/v1/tools/notion', ctx => toolHandler('notion', ctx))).response.status).toBe(404);
    expect((await call('/api/v1/creators/carol', ctx => creatorHandler('carol', ctx))).response.status).toBe(404);
  });
});

describe('recherche', () => {
  it('trouve avec une faute de frappe, comme le site', async () => {
    const { body } = await search('?q=canava&type=tool');
    expect(body.data.map((item: any) => [item.type, item.slug])).toEqual([['tool', 'canva']]);
  });

  it('cherche partout et range outils, créateurs puis coupons', async () => {
    const { body } = await search('?q=alice');
    expect(body.data.map((item: any) => item.type)).toEqual(['creator', 'coupon']);
    expect(body.data[1]).toMatchObject({ type: 'coupon', code: 'ALICE20' });
  });

  it('filtre par type et par catégorie', async () => {
    const coupons = await search('?type=coupon&category=design');
    expect(coupons.body.data.map((item: any) => item.code ?? 'lien').sort()).toEqual(['MERKODFOUND', 'lien']);
    const tools = await search('?type=tool&category=vpn');
    expect(tools.body.data.map((item: any) => item.slug)).toEqual(['nordvpn']);
  });

  it('pagine par curseur sans rien perdre ni répéter', async () => {
    const all = (await search('?type=coupon&limit=50')).body.data.map((item: any) => item.id);
    expect(all).toHaveLength(5);
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const { body } = await search(`?type=coupon&limit=4${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...body.data.map((item: any) => item.id));
      cursor = body.nextCursor;
      pages++;
    } while (cursor && pages < 5);
    expect(pages).toBe(2);
    expect(seen).toEqual(all);
  });

  it('refuse les paramètres invalides avec une erreur JSON cohérente', async () => {
    for (const query of ['?limit=0', '?limit=51', '?limit=abc', '?cursor=zzz', '?type=autre', '?category=inconnue', `?q=${'x'.repeat(101)}`]) {
      const { response, body } = await search(query);
      expect(response.status, query).toBe(400);
      expect(body).toEqual({ error: { code: 'invalid_parameter', message: expect.any(String) } });
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
  });
});

describe('introuvable', () => {
  it('répond 404 en JSON pour un coupon, un outil ou un créateur inconnu', async () => {
    const unknown = '00000000-0000-4000-8000-000000000000';
    for (const [path, handler] of [
      [`/api/v1/coupons/${unknown}`, (ctx: any) => couponHandler(unknown, ctx)],
      ['/api/v1/tools/nope', (ctx: any) => toolHandler('nope', ctx)],
      ['/api/v1/creators/nope', (ctx: any) => creatorHandler('nope', ctx)],
    ] as [string, Handler][]) {
      const { response, body } = await call(path, handler);
      expect(response.status).toBe(404);
      expect(body.error.code).toBe('not_found');
    }
  });

  it('un identifiant de coupon mal formé est une erreur de paramètre', async () => {
    const { response, body } = await call('/api/v1/coupons/abc', ctx => couponHandler('abc', ctx));
    expect(response.status).toBe(400);
    expect(body.error.code).toBe('invalid_parameter');
  });
});

describe('limite de débit, cache et CORS', () => {
  const ok = (ctx: any) => toolsHandler(new URLSearchParams(), ctx);

  it('bloque la 61e requête d’une même IP avec Retry-After, sans toucher aux autres IP', async () => {
    const ip = '192.168.50.1';
    const statuses: number[] = [];
    let last: Response | undefined;
    const catalog = publicCatalog(await loadCatalog(db));
    const quick = deps({ getCatalog: async () => catalog });
    for (let i = 0; i < 61; i++) { last = await serve(get('/api/v1/tools', ip), ok, quick); statuses.push(last.status); }
    expect(statuses.slice(0, 60).every(status => status === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
    expect(Number(last!.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await last!.json()).toEqual({ error: { code: 'rate_limited', message: expect.any(String) } });
    expect(last!.headers.get('Cache-Control')).toBe('no-store');
    expect((await serve(get('/api/v1/tools', '192.168.50.2'), ok, quick)).status).toBe(200);
  }, 60_000);

  it('ne garde que l’IP hachée dans la base, jamais l’IP elle-même', async () => {
    const keys = (await db.select().from(schema.rateLimits)).map(row => row.key);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every(key => /^api:[0-9a-f]{64}$/.test(key))).toBe(true);
  });

  it('sert quand même si le compteur de débit est en panne', async () => {
    const { response } = await call('/api/v1/tools', ok, { getDb: () => { throw new Error('base en panne'); } });
    expect(response.status).toBe(200);
  });

  it('répond 500 en JSON si le catalogue est illisible', async () => {
    const { response, body } = await call('/api/v1/tools', ok, { getCatalog: async () => { throw new Error('boom'); } });
    expect(response.status).toBe(500);
    expect(body).toEqual({ error: { code: 'internal_error', message: expect.any(String) } });
  });

  it('répond 503 si le sel de hachage manque (pas de limite possible)', async () => {
    const { response, body } = await call('/api/v1/tools', ok, { salt: () => '' });
    expect(response.status).toBe(503);
    expect(body.error.code).toBe('unavailable');
  });

  it('met les réponses en cache public et ouvre le CORS en lecture', async () => {
    const { response } = await call('/api/v1/tools', ok);
    expect(response.headers.get('Cache-Control')).toMatch(/^public, .*s-maxage=\d+/);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('GET, HEAD, OPTIONS');
    expect(response.headers.get('Content-Type')).toContain('application/json');
    const options = preflight();
    expect(options.status).toBe(204);
    expect(options.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('spécification servie', () => {
  it('annonce l’adresse du site', () => {
    expect(openApiDocument(BASE).servers).toEqual([{ url: BASE }]);
  });
});
