import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { API_LIMITS, API_ROUTES, COUPON_FIELDS, MCP_LIMITS, MCP_TOOLS, NEVER_RETURNED, apiExamples, mcpExamples } from './ai-assistants';
import { MCP_RULE } from './rate-limit';
import { MCP_MAX_BODY_BYTES } from './mcp/endpoint';
import { MCP_DEFAULT_LIMIT, MCP_MAX_LIMIT } from './mcp/tools';
import { openApiDocument } from './api-v1/openapi';
import { sitemapEntries } from './seo';
import { routes } from './routes';

const base = 'https://merkod.test';
const examples = apiExamples(base);

describe('apiExamples', () => {
  it('fabrique des commandes curl avec l’adresse du site, sans barre finale en double', () => {
    for (const example of apiExamples(`${base}/`)) {
      expect(example.command).toMatch(new RegExp(`^curl "${base}/api/v1/`));
      expect(example.command).not.toContain('//api');
    }
  });

  it('ne cite que des routes qui existent dans la spécification OpenAPI', () => {
    const paths = Object.keys(openApiDocument(base).paths);
    for (const example of examples) {
      const route = new URL(example.command.match(/"([^"]+)"/)![1]).pathname;
      const known = paths.some(spec => new RegExp(`^${spec.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(route));
      expect(known, route).toBe(true);
    }
    for (const route of API_ROUTES) expect(paths).toContain(route.path);
  });

  it('montre un coupon avec exactement les champs du schéma Coupon', () => {
    const spec = openApiDocument(base).components.schemas.Coupon as { properties: Record<string, unknown> };
    const coupon = (examples.find(example => example.id === 'coupon')!.response as { data: Record<string, unknown> }).data;
    expect(Object.keys(coupon).sort()).toEqual(Object.keys(spec.properties).sort());
    expect(coupon.conditions).toBeNull();
  });

  it('ne montre aucune donnée privée dans les réponses', () => {
    const keys = (value: unknown): string[] => (value && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, item]) => [key, ...keys(item)]) : []);
    const all = examples.flatMap(example => keys(example.response));
    for (const forbidden of ['email', 'ip', 'ipHash', 'note', 'notes', 'cost', 'costUsd', 'votes', 'success', 'copies', 'status_note']) {
      expect(all).not.toContain(forbidden);
    }
  });

  it('reprend les limites de l’API', () => {
    expect(API_LIMITS.requestsPerMinute).toBe(60);
    expect(API_LIMITS.maxLimit).toBe(50);
  });

  it('décrit chaque champ d’un coupon', () => {
    const spec = openApiDocument(base).components.schemas.Coupon as { properties: Record<string, unknown> };
    const described = COUPON_FIELDS.flatMap(field => field.name.split(' / '));
    expect(described.sort()).toEqual(Object.keys(spec.properties).filter(key => !['id', 'tool'].includes(key)).sort());
  });
});

describe('serveur MCP', () => {
  const server = readFileSync(path.join(process.cwd(), 'lib', 'mcp', 'server.ts'), 'utf8');

  it('décrit exactement les outils enregistrés par le serveur', () => {
    const registered = [...server.matchAll(/registerTool\('(\w+)'/g)].map(match => match[1]);
    expect(MCP_TOOLS.map(tool => tool.name)).toEqual(registered);
  });

  it('fabrique des commandes curl JSON-RPC avec les en-têtes exigés', () => {
    const examples = mcpExamples(`${base}/`);
    expect(examples.map(example => example.id)).toEqual(['initialize', 'tools-list', 'tools-call']);
    for (const example of examples) {
      expect(example.command).toContain(`curl -s "${base}/api/mcp"`);
      expect(example.command).toContain('content-type: application/json');
      expect(example.command).toContain('accept: application/json, text/event-stream');
      const body = JSON.parse(example.command.slice(example.command.indexOf("-d '") + 4, -1));
      expect(body.jsonrpc).toBe('2.0');
    }
    expect(mcpExamples(base)[2].command).toContain('"name":"search_coupons"');
  });
});

describe('page /for-ai', () => {
  const dir = path.join(process.cwd(), 'app', '(site)', 'for-ai');
  const sources = readdirSync(dir).map(file => readFileSync(path.join(dir, file), 'utf8'));

  it('n’évoque l’e-mail ni les données privées en dehors de la liste « jamais renvoyé »', () => {
    for (const source of sources) expect(source).not.toMatch(/e-?mail|adresse IP/i);
    expect(NEVER_RETURNED.join(' ')).toMatch(/e-mail/);
  });

  it('n’annonce rien (« bientôt »)', () => {
    for (const source of sources) expect(source).not.toMatch(/bientôt|prochainement/i);
  });

  it('a une section « Serveur MCP » dont les chiffres viennent du code', () => {
    const page = sources.join('\n');
    expect(page).toContain('title="Serveur MCP"');
    expect(page).toContain('<McpServer base={base} />');
    expect(page).toMatch(/MCP_LIMITS\.callsPerMinute/);
    expect(MCP_LIMITS).toEqual({ callsPerMinute: MCP_RULE.limit, maxBodyKb: MCP_MAX_BODY_BYTES / 1024, defaultLimit: MCP_DEFAULT_LIMIT, maxLimit: MCP_MAX_LIMIT });
    expect(page).not.toMatch(/\b(60|64|20) (requêtes|Ko)/);
  });

  it('est dans le sitemap et dans les routes', () => {
    expect(routes.forAi).toBe('/for-ai');
    const urls = sitemapEntries({ categories: [], tools: [], codes: [] }, [], base).map(entry => entry.url);
    expect(urls).toContain(`${base}/for-ai`);
  });
});
