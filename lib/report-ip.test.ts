import { describe, expect, it } from 'vitest';
import { normalizeReportIp } from './report-ip';

describe('normalizeReportIp', () => {
  it('garde une IPv4 telle quelle', () => {
    expect(normalizeReportIp('203.0.113.7')).toBe('203.0.113.7');
  });

  it('ramène une IPv4 mappée en IPv6 à l’IPv4, dans les deux écritures', () => {
    expect(normalizeReportIp('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(normalizeReportIp('::FFFF:cb00:7107')).toBe('203.0.113.7');
    expect(normalizeReportIp('0:0:0:0:0:ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('réduit une IPv6 à son préfixe /64 : deux adresses d’un même /64 sont la même personne', () => {
    const a = normalizeReportIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
    expect(a).toBe('2001:db8:1:2::/64');
    expect(normalizeReportIp('2001:0db8:0001:0002::1')).toBe(a);
    expect(normalizeReportIp('2001:db8:1:2:ffff::')).toBe(a);
    expect(normalizeReportIp('2001:db8:1:3::1')).not.toBe(a);
  });

  it('gère « :: » en tête et le /64 vide, et ignore l’identifiant de zone', () => {
    expect(normalizeReportIp('::1')).toBe('0:0:0:0::/64');
    expect(normalizeReportIp('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
  });

  it('laisse inchangé ce qui n’est pas une adresse (« unknown »)', () => {
    expect(normalizeReportIp('unknown')).toBe('unknown');
    expect(normalizeReportIp(' 203.0.113.7 ')).toBe('203.0.113.7');
  });
});
