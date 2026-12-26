// Contenu de la page « Merkod pour les assistants IA » (/for-ai) : les exemples de requêtes de l'API publique v1 et
// ce qu'elle renvoie ou ne renvoie jamais. Sans base ni réseau, pour que les tests vérifient les exemples.
// Les extraits de réponse ont été relevés sur une copie locale du site (PGlite) en lançant les commandes ci-dessous :
// la forme et les champs sont ceux de l'API, les valeurs (codes, dates, statuts) dépendent du catalogue du moment.
import { API_RULE } from './rate-limit';
import { DEFAULT_LIMIT, MAX_LIMIT } from './api-v1/params';
import { MCP_RULE } from './rate-limit';
import { MCP_PATH } from './mcp/protocol';
import { MCP_MAX_BODY_BYTES } from './mcp/endpoint';
import { MCP_DEFAULT_LIMIT, MCP_MAX_LIMIT } from './mcp/tools';

export const API_BASE_PATH = '/api/v1';

export const API_LIMITS = {
  requestsPerMinute: API_RULE.limit,
  cacheMinutes: 5,
  /** Les données viennent du catalogue en cache du site (ADR-0051) : jusqu'à une heure de retard sur l'admin. */
  maxDelayHours: 1,
  defaultLimit: DEFAULT_LIMIT,
  maxLimit: MAX_LIMIT,
} as const;

export type ApiRoute = { method: 'GET'; path: string; what: string };

export const API_ROUTES: ApiRoute[] = [
  { method: 'GET', path: '/api/v1/search', what: 'Chercher des outils, des créateurs et des coupons (paramètres q, type, category, limit, cursor).' },
  { method: 'GET', path: '/api/v1/coupons/{id}', what: 'Lire un coupon par son identifiant.' },
  { method: 'GET', path: '/api/v1/tools', what: 'Lister les outils qui ont au moins un code visible.' },
  { method: 'GET', path: '/api/v1/tools/{slug}', what: 'Lire un outil et ses coupons visibles.' },
  { method: 'GET', path: '/api/v1/creators', what: 'Lister les créateurs qui ont au moins un code visible.' },
  { method: 'GET', path: '/api/v1/creators/{slug}', what: 'Lire un créateur et ses coupons visibles.' },
  { method: 'GET', path: '/api/v1/openapi.json', what: 'La spécification OpenAPI 3.1 complète, lisible par une machine.' },
];

/** Ce que l'API ne renvoie jamais. Seul endroit de la page où ces mots apparaissent. */
export const NEVER_RETURNED = [
  'Aucune adresse e-mail',
  'Aucune adresse IP',
  'Aucune note interne de l’équipe',
  'Aucun coût (outil d’IA ou autre)',
  'Aucune statistique privée (copies, votes)',
  'Aucun code en attente de relecture, rejeté ou archivé',
] as const;

/** Champs d'un coupon, dans l'ordre de la réponse, avec ce que chacun veut dire. */
export const COUPON_FIELDS: { name: string; meaning: string }[] = [
  { name: 'code', meaning: 'Le code à taper, ou null pour une offre qui se prend par son lien.' },
  { name: 'offerUrl', meaning: 'Le lien de l’offre, tel que le créateur l’a donné. Merkod n’y ajoute rien.' },
  { name: 'discount', meaning: 'La réduction, en texte libre.' },
  { name: 'status / statusLabel', meaning: '« verified » (source vérifiée) ou « to_test » (à tester), et le libellé du badge du site.' },
  { name: 'sourceVerifiedAt', meaning: 'La date du dernier contrôle de la source par Merkod. null quand elle est inconnue.' },
  { name: 'paymentTestedAt', meaning: 'La date où Merkod a testé le code jusqu’au paiement. null : pas fait.' },
  { name: 'expiresOn / expired', meaning: 'La date de fin donnée par le créateur, et si elle est passée.' },
  { name: 'source', meaning: 'La vidéo, le post ou l’épisode d’où vient le code : lien, titre, plateforme.' },
  { name: 'creator / origin', meaning: 'Le créateur crédité (null pour un code trouvé par Merkod) et l’origine du code.' },
  { name: 'conditions', meaning: 'Un objet (nouveaux clients, achat minimum, pays, type de réduction) quand Merkod connaît des conditions, sinon null : inconnues. Dans l’objet, un champ null est inconnu. Jamais « sans condition ».' },
  { name: 'url', meaning: 'La page Merkod où le coupon est présenté.' },
];

export type ApiExample = {
  id: string;
  title: string;
  /** Une phrase qui dit ce que fait la requête. */
  text: string;
  command: string;
  /** Extrait de la réponse (JSON), tel que renvoyé par l'API sur un catalogue local. */
  response: unknown;
};

const SITE = 'https://merkod.com';
const COUPON = {
  id: '761c19fe-6bc5-4d8d-b2bc-178fc3dcff9e',
  code: 'PAD60',
  offerUrl: 'https://incogni.com',
  discount: '60 % sur l’offre annuelle',
  tool: { slug: 'incogni', name: 'Incogni', website: 'https://incogni.com', url: `${SITE}/tools/incogni` },
  creator: { slug: 'phones-and-drones', name: 'Phones And Drones', level: null, url: `${SITE}/@phones-and-drones` },
  status: 'verified',
  statusLabel: 'Source vérifiée',
  sourceVerifiedAt: null,
  paymentTestedAt: null,
  expiresOn: null,
  expired: false,
  source: { url: 'https://www.youtube.com/watch?v=qpiMa48N7s0', title: 'I Tried Incogni... Here\'s Why It\'s the BEST Privacy Service in 2026!', platform: 'youtube', podcast: null },
  origin: 'creator',
  conditions: null,
  url: `${SITE}/tools/incogni`,
};

/** Les exemples de la page, avec l'adresse de base du site (siteUrl()). Chaque commande a été exécutée contre un site local. */
export function apiExamples(base: string): ApiExample[] {
  const root = base.replace(/\/+$/, '');
  return [
    {
      id: 'search',
      title: 'Chercher un outil et ses codes',
      text: 'La recherche du site : sans accents, avec quelques fautes de frappe tolérées. « type=coupon » ne garde que les coupons.',
      command: `curl "${root}/api/v1/search?q=incogni&type=coupon&limit=1"`,
      response: { data: [{ type: 'coupon', ...COUPON }], nextCursor: 'bzox' },
    },
    {
      id: 'tool',
      title: 'Lire un outil',
      text: 'Un outil et tous ses coupons visibles. Le slug est celui de l’adresse /tools/{slug} du site.',
      command: `curl "${root}/api/v1/tools/incogni"`,
      response: {
        data: {
          slug: 'incogni',
          name: 'Incogni',
          category: { slug: 'suppression-de-donnees-personnelles', name: 'Suppression de données personnelles' },
          website: 'https://incogni.com',
          description: 'Fais retirer tes données personnelles des courtiers.',
          codeCount: 2,
          url: `${SITE}/tools/incogni`,
          coupons: ['…un objet coupon par code visible, comme ci-dessus…'],
        },
      },
    },
    {
      id: 'coupon',
      title: 'Lire un coupon',
      text: 'Un coupon par son identifiant. Remplace <id> par le champ id d’une réponse précédente : l’identifiant de l’extrait ci-dessous n’est qu’une illustration.',
      command: `curl "${root}/api/v1/coupons/<id>"`,
      response: { data: COUPON },
    },
    {
      id: 'pagination',
      title: 'Passer à la page suivante',
      text: 'Chaque liste renvoie nextCursor, ou null à la dernière page. Redonne-le tel quel dans cursor : sa valeur est opaque, ne la fabrique pas. Remplace <nextCursor> par la valeur reçue ; l’extrait ci-dessous n’est qu’une illustration.',
      command: `curl "${root}/api/v1/tools?limit=1&cursor=<nextCursor>"`,
      response: {
        data: [{
          slug: 'indy',
          name: 'Indy',
          category: { slug: 'comptabilite-et-facturation', name: 'Comptabilité et facturation' },
          website: 'https://indy.fr',
          description: 'Facturation et comptabilité pour indépendants.',
          codeCount: 2,
          url: `${SITE}/tools/indy`,
        }],
        nextCursor: 'bzoy',
      },
    },
    {
      id: 'openapi',
      title: 'Lire la spécification',
      text: 'Le contrat complet (OpenAPI 3.1) : chemins, paramètres, schémas et erreurs.',
      command: `curl "${root}/api/v1/openapi.json"`,
      response: { openapi: '3.1.0', info: { title: 'API publique Merkod', version: '1.0.0' }, paths: '…' },
    },
  ];
}

export const MCP_LIMITS = {
  callsPerMinute: MCP_RULE.limit,
  maxBodyKb: MCP_MAX_BODY_BYTES / 1024,
  defaultLimit: MCP_DEFAULT_LIMIT,
  maxLimit: MCP_MAX_LIMIT,
} as const;

/** Les quatre outils du serveur MCP (noms de lib/mcp/server.ts, vérifiés par le test). */
export const MCP_TOOLS: { name: string; what: string }[] = [
  { name: 'search_coupons', what: 'Cherche des codes promo publics (texte, outil, créateur, catégorie, pays, nouveaux clients) : code, réduction, statut, date du dernier contrôle de la source, conditions connues, source et page Merkod.' },
  { name: 'get_coupon_details', what: 'La fiche complète d’un code à partir de son identifiant (celui renvoyé par search_coupons).' },
  { name: 'search_tools', what: 'Cherche des outils en ligne : nom, catégorie, site, nombre de codes publics et page Merkod.' },
  { name: 'search_creators', what: 'Cherche des créateurs qui ont au moins un code public : nom, niveau de vérification, outils, nombre de codes et page Merkod.' },
];

export type McpExample = { id: string; title: string; text: string; command: string; response: unknown };

const MCP_HEADERS = '-H "content-type: application/json" -H "accept: application/json, text/event-stream"';
const mcpCommand = (base: string, body: object) => `curl -s "${base.replace(/\/+$/, '')}${MCP_PATH}" ${MCP_HEADERS} \\\n  -d '${JSON.stringify(body)}'`;

/** Exemples JSON-RPC du serveur MCP, exécutés contre un site local ; les réponses sont raccourcies (« … ») là où c’est dit. */
export function mcpExamples(base: string): McpExample[] {
  const initialize = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'curl', version: '1' } } };
  const list = { jsonrpc: '2.0', id: 2, method: 'tools/list' };
  const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'search_coupons', arguments: { query: 'incogni', limit: 1 } } };
  return [
    {
      id: 'initialize', title: 'Ouvrir la session', text: 'Le client se présente et reçoit les consignes du serveur (extrait : le texte complet est plus long).',
      command: mcpCommand(base, initialize),
      response: { result: { protocolVersion: '2025-06-18', capabilities: { tools: { listChanged: true } }, serverInfo: { name: 'merkod', version: '…' },
        instructions: 'Merkod réunit les codes promo donnés par des créateurs (YouTube, podcasts, Instagram…) pour des outils en ligne. … Lecture seule, aucun compte requis. RÈGLES : ne jamais inventer de code promo, de réduction, de date ni de condition. …' }, jsonrpc: '2.0', id: 1 },
    },
    {
      id: 'tools-list', title: 'Lister les outils', text: 'Les quatre outils, avec leur description et leurs paramètres (extrait : les noms).',
      command: mcpCommand(base, list),
      response: { result: { tools: MCP_TOOLS.map(tool => ({ name: tool.name, description: '…', inputSchema: '…' })) }, jsonrpc: '2.0', id: 2 },
    },
    {
      id: 'tools-call', title: 'Chercher un code', text: 'Un appel de search_coupons. La réponse a un texte pour l’assistant et les mêmes données en structuredContent (extrait : le texte, sans structuredContent).',
      command: mcpCommand(base, call),
      response: { result: { content: [{ type: 'text', text: [
        '2 code(s) public(s) trouvé(s) (texte « incogni ») ; affichés : 1 (suite : cursor « bzox »).',
        'Conditions connues pour 0 de ces 1 code(s). Les conditions (pays, nouveaux clients, achat minimum) sont encore inconnues pour la plupart des codes : « inconnu » ne veut jamais dire « sans condition ».',
        '…',
        '1. "Incogni" — "60 % sur l’offre annuelle"',
        '   Code : "PAD60"',
        '   Statut : verified (« Source vérifiée »)',
        '   Source vérifiée par Merkod le : date inconnue',
        '   Conditions : inconnues (Merkod ne les a pas encore renseignées pour ce code)',
        '   Fin de l\'offre : non indiquée par le créateur',
        '   Source ("youtube", donné par "Phones And Drones") : "I Tried Incogni... Here\'s Why It\'s the BEST Privacy Service in 2026!" — "https://www.youtube.com/watch?v=qpiMa48N7s0"',
        '   Page Merkod : https://merkod.com/tools/incogni',
        '',
        'Ne rien inventer : ne donne que les codes, réductions, dates et conditions ci-dessus, et renvoie le lien de la page Merkod.',
      ].join('\n') }], structuredContent: '…' }, jsonrpc: '2.0', id: 3 },
    },
  ];
}
