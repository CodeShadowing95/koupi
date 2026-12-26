import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openApiDocument } from './openapi';

const ROOT = join(process.cwd(), 'app', 'api', 'v1');

/** Toutes les routes de app/api/v1, sous la forme d'adresses OpenAPI (« [id] » devient « {id} »). */
function routesOnDisk(dir = ROOT): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return routesOnDisk(path);
    if (name !== 'route.ts') return [];
    return ['/api/v1/' + relative(ROOT, dir).split(sep).join('/').replace(/\[(\w+)\]/g, '{$1}')];
  });
}

const doc = openApiDocument('https://merkod.test') as any;

describe('spécification OpenAPI', () => {
  it('est une spécification 3.1', () => {
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.info.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('documente chaque route de app/api/v1, et seulement celles-là', () => {
    const onDisk = routesOnDisk().sort();
    expect(onDisk.length).toBeGreaterThanOrEqual(7);
    expect(Object.keys(doc.paths).sort()).toEqual(onDisk);
  });

  it('chaque opération GET a un identifiant unique, une réponse 200 et les erreurs communes', () => {
    const operationIds = new Set<string>();
    for (const [path, item] of Object.entries<any>(doc.paths)) {
      expect(Object.keys(item), path).toEqual(['get']);
      expect(operationIds.has(item.get.operationId), path).toBe(false);
      operationIds.add(item.get.operationId);
      expect(item.get.responses['200'], path).toBeDefined();
      if (path !== '/api/v1/openapi.json') for (const status of ['400', '429', '500']) expect(item.get.responses[status], `${path} ${status}`).toBeDefined();
      for (const param of path.match(/\{(\w+)\}/g) ?? []) {
        expect(item.get.parameters.some((p: any) => p.in === 'path' && `{${p.name}}` === param && p.required), `${path} ${param}`).toBe(true);
      }
    }
  });

  it('toutes les références $ref pointent vers un schéma défini', () => {
    const text = JSON.stringify(doc);
    const refs = [...text.matchAll(/"#\/components\/schemas\/(\w+)"/g)].map(match => match[1]);
    expect(refs.length).toBeGreaterThan(5);
    for (const name of refs) expect(doc.components.schemas[name], name).toBeDefined();
  });

  it('documente que « conditions » null veut dire inconnu', () => {
    expect(doc.components.schemas.Coupon.properties.conditions.description).toMatch(/inconnues/);
    expect(doc.info.description).toMatch(/inconnue/);
  });
});
