import { dependencies, devDependencies } from '../../../../package.json';

export const MCP_INSTALL = `mkdir bunqueue-mcp-runtime\ncd bunqueue-mcp-runtime\nbun add --exact bunqueue@${dependencies.bunqueue} @modelcontextprotocol/sdk@${devDependencies['@modelcontextprotocol/sdk']}`;

export const EMBEDDED_CONFIG = `{
  "mcpServers": {
    "bunqueue": {
      "command": "bun",
      "args": ["/absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp"],
      "env": { "DATA_PATH": "./data/bunq.db" }
    }
  }
}`;

export const TCP_CONFIG = `{
  "mcpServers": {
    "bunqueue": {
      "command": "bun",
      "args": ["/absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp"],
      "env": {
        "BUNQUEUE_MODE": "tcp",
        "BUNQUEUE_HOST": "localhost",
        "BUNQUEUE_PORT": "6789",
        "BUNQUEUE_TOKEN": "your-token"
      }
    }
  }
}`;

export const CLI_ADD =
  'claude mcp add bunqueue -- bun /absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp';

export const MCP_DOCTOR_CMD = 'bunqueue-mcp --doctor --json';

export interface StreamableHttpOptions {
  host: string;
  port: string;
  path: string;
  token: string;
  allowedOrigins: string;
  confirmDestructive: boolean;
  agentProfile: boolean;
  /** Let register_handler call loopback and private addresses. */
  allowPrivateUrls: boolean;
  workflowDb: string;
  workflowPostgresUrl: string;
  workflowPostgresNamespace: string;
}

export const DEFAULT_HTTP_OPTIONS: StreamableHttpOptions = {
  host: '127.0.0.1',
  port: '3333',
  path: '/mcp',
  token: 'your-http-token',
  allowedOrigins: 'https://app.example.com',
  confirmDestructive: true,
  agentProfile: false,
  allowPrivateUrls: false,
  workflowDb: '',
  workflowPostgresUrl: '',
  workflowPostgresNamespace: '',
};

export function buildStreamableHttpCommand(opts: StreamableHttpOptions): string {
  const wfDb = opts.workflowDb.trim();
  const wfPgUrl = opts.workflowPostgresUrl.trim();
  const wfPgNs = opts.workflowPostgresNamespace.trim();
  const envLines: string[] = [
    'BUNQUEUE_MCP_TRANSPORT=http',
    `BUNQUEUE_MCP_HTTP_HOST=${opts.host.trim() || '127.0.0.1'}`,
    `BUNQUEUE_MCP_HTTP_PORT=${opts.port.trim() || '3333'}`,
    `BUNQUEUE_MCP_HTTP_PATH=${opts.path.trim() || '/mcp'}`,
    ...(opts.token.trim() ? [`BUNQUEUE_MCP_HTTP_TOKEN=${opts.token.trim()}`] : []),
    ...(opts.allowedOrigins.trim()
      ? [`BUNQUEUE_MCP_HTTP_ALLOWED_ORIGINS=${opts.allowedOrigins.trim()}`]
      : []),
    ...(opts.confirmDestructive ? ['BUNQUEUE_MCP_CONFIRM=destructive'] : []),
    ...(opts.agentProfile ? ['BUNQUEUE_MCP_PROFILE=agent'] : []),
    ...(opts.allowPrivateUrls ? ['BUNQUEUE_MCP_ALLOW_PRIVATE_URLS=true'] : []),
    ...(wfDb ? [`BUNQUEUE_MCP_WORKFLOW_DB=${wfDb}`] : []),
    ...(wfPgUrl && !wfDb ? [`BUNQUEUE_MCP_WORKFLOW_POSTGRES_URL=${wfPgUrl}`] : []),
    ...(wfPgUrl && !wfDb && wfPgNs ? [`BUNQUEUE_MCP_WORKFLOW_POSTGRES_NAMESPACE=${wfPgNs}`] : []),
  ];
  return [
    ...envLines.map((line) => `${line} \\`),
    '  bun /absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp',
  ].join('\n');
}
