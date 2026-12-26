// Adresse réseau d'un visiteur qui signale un code, ramenée à une forme stable avant hachage : sans cela, une même personne
// aurait des milliers d'adresses IPv6 (tout un /64 lui appartient) ou deux écritures de la même IPv4 (::ffff:a.b.c.d).
// Utilisée par le signalement seulement : le hachage des votes (lib/client.ts) ne change pas.
import { isIPv4, isIPv6 } from 'node:net';

/** IPv6 écrite en 8 groupes de 16 bits (nombres), « :: » et IPv4 finale comprises. null si l'adresse n'est pas une IPv6 valide. */
function ipv6Groups(address: string): number[] | null {
  const bare = address.split('%')[0].toLowerCase();
  if (!isIPv6(bare)) return null;
  let text = bare;
  const tail = text.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (tail) {
    const [a, b, c, d] = tail.slice(1).map(Number);
    text = text.slice(0, tail.index) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, rest] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = rest === undefined ? [] : rest ? rest.split(':') : [];
  const missing = 8 - left.length - right.length;
  const groups = rest === undefined ? left : [...left, ...Array(missing).fill('0'), ...right];
  return groups.length === 8 ? groups.map(group => parseInt(group, 16)) : null;
}

/** IPv4 telle quelle ; ::ffff:a.b.c.d ramenée à l'IPv4 ; autre IPv6 réduite à son préfixe /64 ; le reste (« unknown »…) inchangé. */
export function normalizeReportIp(ip: string): string {
  const value = ip.trim();
  if (isIPv4(value)) return value;
  const groups = ipv6Groups(value);
  if (!groups) return value;
  if (groups.slice(0, 5).every(group => group === 0) && groups[5] === 0xffff) {
    return `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  }
  return `${groups.slice(0, 4).map(group => group.toString(16)).join(':')}::/64`;
}
