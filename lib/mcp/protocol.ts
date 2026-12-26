// Éléments du serveur MCP qui ne touchent ni la base ni le réseau et n'importent rien : le middleware les importe aussi (mode maintenance, ADR-0054).

export const MCP_PATH = '/api/mcp';
export const isMcpPath = (pathname: string) => pathname === MCP_PATH || pathname.startsWith(`${MCP_PATH}/`);

/** Codes d'erreur JSON-RPC : ceux du protocole, puis la plage « erreur du serveur » (-32000 à -32099) pour nos refus. */
export const RPC_SERVER_ERROR = -32000;
export const RPC_INTERNAL_ERROR = -32603;
export const RPC_METHOD_NOT_FOUND = -32601;
export const RPC_PARSE_ERROR = -32700;
export const RPC_INVALID_REQUEST = -32600;

/** Corps d'erreur JSON-RPC sans requête identifiable (id nul), comme l'exige la spécification quand l'identifiant est inconnu. */
export function rpcError(code: number, message: string) {
  return { jsonrpc: '2.0' as const, id: null, error: { code, message } };
}
