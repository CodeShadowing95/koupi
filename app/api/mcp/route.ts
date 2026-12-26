import { mcpEndpoint } from '@/lib/mcp/runtime';

// Serveur MCP (lecture seule, sans état). Détails : docs/decisions/0054-serveur-mcp.md.
export const dynamic = 'force-dynamic';

export const POST = mcpEndpoint;
export const GET = mcpEndpoint;
export const DELETE = mcpEndpoint;
export const OPTIONS = mcpEndpoint;
