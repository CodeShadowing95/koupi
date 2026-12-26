// Contrôle de l'en-tête Origin du serveur MCP (anti « DNS rebinding » de la spécification du transport HTTP) et en-têtes CORS. ADR-0054.
import { siteUrl } from '../seo';

const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

function hostnameOf(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  try { return new URL(text.includes('://') ? text : `https://${text}`).hostname.toLowerCase(); } catch { return null; }
}

/**
 * Noms d'hôte autorisés dans l'en-tête Origin : le site lui-même, la machine locale (outils de développement) et ceux de
 * MCP_ALLOWED_ORIGINS (séparés par des virgules, adresse complète ou nom d'hôte) pour un client MCP qui tourne dans un navigateur.
 */
export function allowedOriginHostnames(env: Record<string, string | undefined> = process.env): string[] {
  const own = hostnameOf(siteUrl(env as NodeJS.ProcessEnv));
  const extra = (env.MCP_ALLOWED_ORIGINS ?? '').split(',').map(hostnameOf);
  return [...new Set([...(own ? [own, own.startsWith('www.') ? own.slice(4) : `www.${own}`] : []), ...LOCAL_HOSTNAMES, ...extra.filter((item): item is string => Boolean(item))])];
}

/** Une requête sans Origin (client MCP, assistant, curl) passe. Avec un Origin : bien formé et dans la liste, sinon refusé (anti « DNS rebinding »). */
export function isOriginAllowed(origin: string | null, allowed: string[]): boolean {
  if (origin === null) return true;
  const hostname = hostnameOf(origin);
  return hostname !== null && /^https?:\/\//i.test(origin) && allowed.includes(hostname);
}

/** En-têtes CORS pour une origine autorisée : on la renvoie telle quelle (jamais « * »), sans cookie ni identifiant. */
export function corsHeaders(origin: string | null, requestedHeaders?: string | null): Record<string, string> {
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': requestedHeaders || 'Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
    'Access-Control-Expose-Headers': 'Retry-After, Mcp-Protocol-Version, Mcp-Session-Id',
    'Access-Control-Max-Age': '86400',
  };
}
