import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Code } from '@/lib/data';

const code = { id: 'c1', tool: 'Notion', toolSlug: 'notion', creator: 'Ali', creatorSlug: 'ali', code: 'ALI10', discount: '-10 %', status: 'verified', expiresOn: null, createdAt: '2026-10-01T10:00:00.000Z', lastTestedAt: null } as Code;

async function sitemapAt(day: string, codes: Code[]) {
  vi.resetModules();
  vi.setSystemTime(new Date(`${day}T12:00:00Z`));
  vi.doMock('@/lib/catalog-server', () => ({ getCatalog: async () => ({ categories: [], tools: [], codes }) }));
  vi.doMock('@/lib/site-settings-server', () => ({ getSiteState: async () => ({ off: [], maintenance: false }) }));
  const { default: sitemap } = await import('./sitemap');
  return (await sitemap()).map(entry => entry.url);
}

describe('app/sitemap.ts', () => {
  afterEach(() => { vi.useRealTimers(); vi.doUnmock('@/lib/catalog-server'); vi.doUnmock('@/lib/site-settings-server'); });

  it('lists the season page in season only', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    expect(await sitemapAt('2026-12-10', [code])).toContain('https://merkod.com/noel');
    expect(await sitemapAt('2026-12-10', [code])).not.toContain('https://merkod.com/black-friday');
    const summer = await sitemapAt('2026-06-10', [code]);
    expect(summer.some(url => /black-friday|noel|soldes/.test(url))).toBe(false);
    expect(summer).toContain('https://merkod.com/about');
  });
});
