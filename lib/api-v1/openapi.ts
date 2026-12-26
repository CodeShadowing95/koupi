// Spécification OpenAPI 3.1 de l'API publique v1, écrite à la main. lib/api-v1/openapi.test.ts vérifie que chaque route
// de app/api/v1/ y figure (et l'inverse) : une route ajoutée sans la documenter fait échouer les tests.
import { DEFAULT_LIMIT, MAX_LIMIT } from './params';

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const nullable = (schema: Record<string, unknown>) => ({ oneOf: [schema, { type: 'null' }] });
const str = (description: string) => ({ type: 'string', description });
const nullableStr = (description: string) => nullable(str(description));

const errorResponse = (description: string) => ({ description, content: { 'application/json': { schema: ref('Error') } } });
const sharedResponses = {
  '400': errorResponse('Paramètre invalide (code `invalid_parameter`).'),
  '429': { ...errorResponse('Trop de requêtes (code `rate_limited`). Réessaie après le délai de `Retry-After`.'), headers: { 'Retry-After': { description: 'Secondes à attendre.', schema: { type: 'integer' } } } },
  '500': errorResponse('Erreur du serveur (code `internal_error`).'),
  '503': errorResponse('Indisponible : maintenance du site ou API momentanément coupée (codes `maintenance`, `unavailable`).'),
};
const ok = (description: string, schema: unknown) => ({ '200': { description, content: { 'application/json': { schema } } } });
const page = (item: unknown) => ({ type: 'object', required: ['data', 'nextCursor'], properties: { data: { type: 'array', items: item }, nextCursor: nullableStr('Curseur de la page suivante, null à la dernière page.') } });

const limit = { name: 'limit', in: 'query', description: `Nombre de résultats par page, de 1 à ${MAX_LIMIT} (${DEFAULT_LIMIT} par défaut).`, schema: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT } };
const cursor = { name: 'cursor', in: 'query', description: 'Curseur opaque : la valeur `nextCursor` de la page précédente.', schema: { type: 'string' } };
const category = { name: 'category', in: 'query', description: 'Slug d’une catégorie (voir le champ `category.slug` des outils).', schema: { type: 'string' } };
const notFound = { '404': errorResponse('Introuvable (code `not_found`).') };

const level = nullable({ type: 'string', enum: ['checked', 'verified'], description: 'Niveau du créateur : « checked » (contrôlé par Merkod) ou « verified » (créateur vérifié). null : seulement repéré.' });

export function openApiDocument(baseUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'API publique Merkod',
      version: '1.0.0',
      description: [
        'Lecture seule des codes promo donnés par des créateurs, avec leur source. Elle ne renvoie que ce que le site merkod.com montre déjà :',
        'les codes vérifiés ou à tester des univers affichés. Les codes en attente ou rejetés, les e-mails, les notes internes et les statistiques privées n’en font jamais partie.',
        '',
        'Limite : 60 requêtes par minute et par adresse IP. Les réponses sont mises en cache (5 minutes côté CDN) et le catalogue peut avoir jusqu’à une heure de retard sur l’admin.',
        'Une valeur `null` veut dire « inconnue » : par exemple `conditions` est `null` tant que Merkod ne connaît aucune condition de l’offre, ce qui ne veut pas dire « sans condition ».',
        'Aucun lien d’affiliation de Merkod n’est ajouté : `offerUrl` est le lien donné par le créateur, tel quel.',
      ].join('\n'),
    },
    servers: [{ url: baseUrl }],
    tags: [{ name: 'Recherche' }, { name: 'Coupons' }, { name: 'Outils' }, { name: 'Créateurs' }, { name: 'Documentation' }],
    paths: {
      '/api/v1/search': {
        get: {
          tags: ['Recherche'], operationId: 'search', summary: 'Chercher des outils, des créateurs et des coupons',
          description: 'Même recherche que le site (sans accents, avec quelques fautes de frappe tolérées). Sans `q`, liste tout ce qui correspond aux filtres. Ordre : outils, créateurs, puis coupons.',
          parameters: [
            { name: 'q', in: 'query', description: 'Texte cherché, 100 caractères au plus.', schema: { type: 'string', maxLength: 100 } },
            { name: 'type', in: 'query', description: 'Limiter à un seul type de résultat.', schema: { type: 'string', enum: ['tool', 'creator', 'coupon'] } },
            category, limit, cursor,
          ],
          responses: { ...ok('Une page de résultats, chacun avec son `type`.', page(ref('SearchResult'))), ...sharedResponses },
        },
      },
      '/api/v1/coupons/{id}': {
        get: {
          tags: ['Coupons'], operationId: 'getCoupon', summary: 'Lire un coupon',
          parameters: [{ name: 'id', in: 'path', required: true, description: 'Identifiant du coupon (UUID).', schema: { type: 'string', format: 'uuid' } }],
          responses: { ...ok('Le coupon.', { type: 'object', required: ['data'], properties: { data: ref('Coupon') } }), ...notFound, ...sharedResponses },
        },
      },
      '/api/v1/tools': {
        get: {
          tags: ['Outils'], operationId: 'listTools', summary: 'Lister les outils qui ont au moins un code visible',
          parameters: [category, limit, cursor],
          responses: { ...ok('Une page d’outils.', page(ref('Tool'))), ...sharedResponses },
        },
      },
      '/api/v1/tools/{slug}': {
        get: {
          tags: ['Outils'], operationId: 'getTool', summary: 'Lire un outil et ses coupons visibles',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { ...ok('L’outil avec ses coupons.', { type: 'object', required: ['data'], properties: { data: ref('ToolDetail') } }), ...notFound, ...sharedResponses },
        },
      },
      '/api/v1/creators': {
        get: {
          tags: ['Créateurs'], operationId: 'listCreators', summary: 'Lister les créateurs qui ont au moins un code visible',
          parameters: [limit, cursor],
          responses: { ...ok('Une page de créateurs, le plus de codes d’abord.', page(ref('Creator'))), ...sharedResponses },
        },
      },
      '/api/v1/creators/{slug}': {
        get: {
          tags: ['Créateurs'], operationId: 'getCreator', summary: 'Lire un créateur et ses coupons visibles',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { ...ok('Le créateur avec ses coupons.', { type: 'object', required: ['data'], properties: { data: ref('CreatorDetail') } }), ...notFound, ...sharedResponses },
        },
      },
      '/api/v1/openapi.json': {
        get: {
          tags: ['Documentation'], operationId: 'getOpenApi', summary: 'Cette spécification OpenAPI 3.1',
          responses: { '200': { description: 'Le document OpenAPI.', content: { 'application/json': { schema: { type: 'object' } } } } },
        },
      },
    },
    components: {
      schemas: {
        Error: {
          type: 'object', required: ['error'],
          properties: { error: { type: 'object', required: ['code', 'message'], properties: {
            code: { type: 'string', enum: ['invalid_parameter', 'not_found', 'rate_limited', 'maintenance', 'unavailable', 'internal_error'] },
            message: str('Explication en français.'),
          } } },
        },
        Coupon: {
          type: 'object',
          required: ['id', 'code', 'offerUrl', 'discount', 'tool', 'creator', 'status', 'statusLabel', 'sourceVerifiedAt', 'paymentTestedAt', 'expiresOn', 'expired', 'source', 'origin', 'conditions', 'url'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            code: nullableStr('Le code à taper. null pour une offre qui se prend par son lien (voir `offerUrl`).'),
            offerUrl: nullableStr('Lien de l’offre donné par le créateur, tel quel. null s’il n’y en a pas.'),
            discount: str('La réduction, en texte libre (« -20 % la première année »).'),
            tool: { type: 'object', required: ['slug', 'name', 'website', 'url'], properties: { slug: { type: 'string' }, name: { type: 'string' }, website: nullableStr('Site de l’outil.'), url: { type: 'string', format: 'uri', description: 'Page Merkod de l’outil.' } } },
            creator: nullable({ type: 'object', required: ['slug', 'name', 'level', 'url'], properties: { slug: { type: 'string' }, name: { type: 'string' }, level, url: { type: 'string', format: 'uri' } }, description: 'Le créateur qui a donné le code. null pour un code trouvé par Merkod.' }),
            status: { type: 'string', enum: ['verified', 'to_test'], description: '« verified » : Merkod a vérifié que le code vient bien du créateur. « to_test » : pas encore vérifié, les votes des visiteurs disent s’il marche.' },
            statusLabel: str('Libellé du badge du site, sans date (« Testé au paiement », « À tester »…). Dit « Peut-être expiré » quand la date de fin est passée.'),
            sourceVerifiedAt: nullable({ type: 'string', format: 'date-time', description: 'Date du dernier contrôle de la source par Merkod. null quand elle est inconnue.' }),
            paymentTestedAt: nullable({ type: 'string', format: 'date-time', description: 'Date du test jusqu’au paiement (la réduction s’appliquait). null : Merkod ne l’a pas fait.' }),
            expiresOn: nullable({ type: 'string', format: 'date', description: 'Date de fin donnée par le créateur. null : le créateur n’en a pas donné.' }),
            expired: { type: 'boolean', description: 'La date de fin est passée. Merkod doit alors revérifier le code.' },
            source: { type: 'object', required: ['url', 'title', 'platform', 'podcast'], properties: {
              url: { type: 'string', format: 'uri', description: 'La vidéo, le post ou l’épisode où le créateur donne le code.' },
              title: { type: 'string' },
              platform: nullable({ type: 'string', enum: ['youtube', 'instagram', 'tiktok', 'twitch', 'x', 'snapchat', 'podcast', 'other'], description: 'Plateforme de la source, déduite de son adresse.' }),
              podcast: nullableStr('Nom du podcast suivi, pour un épisode.'),
            } },
            origin: { type: 'string', enum: ['creator', 'merkod'], description: '« creator » : donné par un créateur. « merkod » : trouvé par Merkod, sans créateur.' },
            conditions: {
              description: 'Conditions de l’offre. null : inconnues (Merkod n’en connaît aucune), ce qui ne veut pas dire « sans condition ». Dans l’objet, chaque champ null est inconnu ; newCustomersOnly false veut dire « non ».',
              oneOf: [{ type: 'null' }, {
                type: 'object',
                required: ['newCustomersOnly', 'minPurchase', 'countries', 'discountKind'],
                properties: {
                  newCustomersOnly: nullable({ type: 'boolean', description: 'true : réservé aux nouveaux clients ; false : non réservé ; null : inconnu.' }),
                  minPurchase: nullable({ type: 'string', description: 'Achat minimum, texte court (« 30 € »). null : inconnu.' }),
                  countries: nullable({ type: 'array', items: { type: 'string', description: 'Code pays ISO à 2 lettres.' }, description: 'Pays où le code marche. null : inconnu.' }),
                  discountKind: nullable({ type: 'string', enum: ['percent', 'amount', 'free_trial', 'free_shipping', 'other'], description: 'Type de réduction. null : inconnu.' }),
                },
              }],
            },
            url: { type: 'string', format: 'uri', description: 'Page Merkod où le coupon est présenté.' },
          },
        },
        Tool: {
          type: 'object', required: ['slug', 'name', 'category', 'website', 'description', 'codeCount', 'url'],
          properties: {
            slug: { type: 'string' }, name: { type: 'string' },
            category: nullable({ type: 'object', required: ['slug', 'name'], properties: { slug: { type: 'string' }, name: { type: 'string' } } }),
            website: { type: 'string' }, description: { type: 'string' },
            codeCount: { type: 'integer', description: 'Nombre de codes visibles.' },
            url: { type: 'string', format: 'uri' },
          },
        },
        ToolDetail: { allOf: [ref('Tool'), { type: 'object', required: ['coupons'], properties: { coupons: { type: 'array', items: ref('Coupon') } } }] },
        Creator: {
          type: 'object', required: ['slug', 'name', 'level', 'codeCount', 'tools', 'url'],
          properties: {
            slug: { type: 'string' }, name: { type: 'string' }, level,
            codeCount: { type: 'integer', description: 'Nombre de codes visibles.' },
            tools: { type: 'array', items: { type: 'object', required: ['slug', 'name'], properties: { slug: { type: 'string' }, name: { type: 'string' } } } },
            url: { type: 'string', format: 'uri' },
          },
        },
        CreatorDetail: { allOf: [ref('Creator'), { type: 'object', required: ['coupons'], properties: { coupons: { type: 'array', items: ref('Coupon') } } }] },
        SearchResult: {
          oneOf: [
            { allOf: [{ type: 'object', required: ['type'], properties: { type: { const: 'tool' } } }, ref('Tool')] },
            { allOf: [{ type: 'object', required: ['type'], properties: { type: { const: 'creator' } } }, ref('Creator')] },
            { allOf: [{ type: 'object', required: ['type'], properties: { type: { const: 'coupon' } } }, ref('Coupon')] },
          ],
          discriminator: { propertyName: 'type' },
        },
      },
    },
  };
}
