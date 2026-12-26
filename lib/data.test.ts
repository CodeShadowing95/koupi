import { describe, expect, it } from 'vitest';
import { searchCodes, searchTools, type Code, type Tool } from './data';

const tool = (slug: string, name: string, category: string): Tool => ({ slug, name, category, website: `https://${slug}.com`, description: '', priority: 1, codes: 1 });
const tools = [tool('nordvpn', 'NordVPN', 'VPN et sécurité'), tool('surfshark', 'Surfshark', 'VPN et sécurité'), tool('qonto', 'Qonto', 'Finance et freelance')];

const code = (id: string, toolName: string, creator: string, extra: Partial<Code> = {}): Code => ({
  id, tool: toolName, toolSlug: toolName.toLowerCase(), creator, creatorSlug: creator.toLowerCase().replace(/\s/g, '-'), code: `${id.toUpperCase()}10`,
  discount: '-10 %', status: 'verified', source: '', sourceTitle: '', votes: 0, success: 0,
  lastTestedAt: null, paymentTestedAt: null, expiresOn: null, createdAt: '2026-11-01', ...extra,
});

describe('searchTools', () => {
  it('trouve un outil par son nom, sans accents ni espaces', () => {
    expect(searchTools(tools, 'nord vpn').map(t => t.slug)).toEqual(['nordvpn']);
  });
  it('trouve aussi les outils de la catégorie, après ceux dont le nom correspond', () => {
    expect(searchTools(tools, 'vpn').map(t => t.slug)).toEqual(['nordvpn', 'surfshark']);
    expect(searchTools(tools, 'securite').map(t => t.slug)).toEqual(['nordvpn', 'surfshark']);
  });
  it('pardonne une faute de frappe, après les correspondances exactes', () => {
    expect(searchTools(tools, 'surfhsark').map(t => t.slug)).toEqual(['surfshark']);
    expect(searchTools(tools, 'nordvnp').map(t => t.slug)).toEqual(['nordvpn']);
    expect(searchTools(tools, 'finnce').map(t => t.slug)).toEqual(['qonto']);
  });
  it("met le nom identique avant le nom qui le contient", () => {
    const more = [tool('canva-pro', 'Affinity Canva', 'Design'), tool('canva', 'Canva', 'Design')];
    expect(searchTools(more, 'canva').map(t => t.slug)).toEqual(['canva', 'canva-pro']);
  });
  it('ne devine rien sur une recherche de moins de 5 lettres', () => {
    expect(searchTools(tools, 'qnto')).toEqual([]);
  });
});

describe('searchCodes', () => {
  const codes = [
    code('a', 'Surfshark', 'Tutorial Stack', { success: 70, votes: 10 }),
    code('b', 'NordVPN', 'Tutorial Stack', { success: 90, votes: 5 }),
    code('c', 'Qonto', 'Silicon Carne'),
    code('d', 'NordVPN', 'Autre', { status: 'pending' }),
  ];
  it('rien pour une recherche vide', () => {
    expect(searchCodes(codes, tools, '  ')).toEqual([]);
  });
  it('ne montre que les codes publics', () => {
    expect(searchCodes(codes, tools, 'nordvpn').map(c => c.id)).toEqual(['b']);
  });
  it('exclut les codes dont la date de fin est passée', () => {
    const withExpired = [...codes, code('e', 'NordVPN', 'Tutorial Stack', { expiresOn: '2026-10-01' }), code('f', 'NordVPN', 'Tutorial Stack', { expiresOn: '2026-12-31' })];
    expect(searchCodes(withExpired, tools, 'nordvpn', new Date('2026-11-02T10:00:00Z')).map(c => c.id).sort()).toEqual(['b', 'f']);
  });
  it("cherche par outil, créateur, code et catégorie, le nom de l'outil d'abord", () => {
    expect(searchCodes(codes, tools, 'vpn').map(c => c.id)).toEqual(['b', 'a']);
    expect(searchCodes(codes, tools, 'tutorialstack').map(c => c.id)).toEqual(['b', 'a']);
    expect(searchCodes(codes, tools, 'C10').map(c => c.id)).toEqual(['c']);
    expect(searchCodes(codes, tools, 'finance').map(c => c.id)).toEqual(['c']);
  });
  it('trouve malgré une faute, après les correspondances exactes', () => {
    expect(searchCodes(codes, tools, 'silicn carne').map(c => c.id)).toEqual(['c']);
    expect(searchCodes(codes, tools, 'surfshrak').map(c => c.id)).toEqual(['a']);
  });
});
