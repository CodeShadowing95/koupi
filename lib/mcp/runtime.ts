// Branchement du serveur MCP sur le site : base, catalogue en cache, adresse publique. Utilisé par app/api/mcp/route.ts.
import { getDb } from '@/db';
import { runtimeDeps } from '../api-v1/runtime';
import packageJson from '../../package.json';
import { createMcpEndpoint } from './endpoint';
import { allowedOriginHostnames } from './origin';

export const mcpEndpoint = createMcpEndpoint({
  ...runtimeDeps,
  getDb,
  version: packageJson.version,
  allowedOrigins: () => allowedOriginHostnames(),
});
