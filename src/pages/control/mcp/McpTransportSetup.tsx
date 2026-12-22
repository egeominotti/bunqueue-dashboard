import { useState } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import {
  buildStreamableHttpCommand,
  CLI_ADD,
  DEFAULT_HTTP_OPTIONS,
  EMBEDDED_CONFIG,
  type StreamableHttpOptions,
  TCP_CONFIG,
} from './setup';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export function McpCodeBlock({ code }: { code: string }) {
  return (
    <div className="relative min-w-0 max-w-full">
      <div className="absolute right-2 top-2">
        <CopyButton value={code} />
      </div>
      <pre className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg border border-line bg-surface-2 p-4 pr-12 font-mono text-xs leading-relaxed text-fg">
        {code}
      </pre>
    </div>
  );
}

function InlineChip({ children }: { children: string }) {
  return (
    <span className="max-w-full break-all rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.786rem] text-muted">
      {children}
    </span>
  );
}

export function McpTransportSetup() {
  const [transport, setTransport] = useState<'stdio' | 'http'>('stdio');
  const [httpOpts, setHttpOpts] = useState<StreamableHttpOptions>(DEFAULT_HTTP_OPTIONS);
  const patch = (next: Partial<StreamableHttpOptions>) =>
    setHttpOpts((prev) => ({ ...prev, ...next }));

  return (
    <div className="mb-6">
      <div
        role="tablist"
        aria-label="MCP transport"
        className="mb-4 flex gap-2 border-b border-line"
      >
        {(
          [
            ['stdio', 'stdio (default)'],
            ['http', 'Streamable HTTP'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={transport === id}
            onClick={() => setTransport(id)}
            className={
              transport === id
                ? `border-b-2 border-accent px-4 py-2 text-sm font-medium text-fg ${FOCUS_RING}`
                : `border-b-2 border-transparent px-4 py-2 text-sm text-faint hover:text-fg ${FOCUS_RING}`
            }
          >
            {label}
          </button>
        ))}
      </div>

      {transport === 'stdio' ? (
        <>
          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <Card className="min-w-0">
              <CardHeader title="Embedded mode (default)" />
              <p className="mb-3 text-sm text-muted">
                Direct SQLite access, no running server. Point <InlineChip>DATA_PATH</InlineChip> at
                the bunqueue database file. Best for a local agent on the same machine.
              </p>
              <McpCodeBlock code={EMBEDDED_CONFIG} />
            </Card>

            <Card className="min-w-0">
              <CardHeader title="TCP mode (remote server)" />
              <p className="mb-3 text-sm text-muted">
                Connect to a running bunqueue server over its TCP protocol port (
                <InlineChip>6789</InlineChip>, distinct from the HTTP admin API on 6790). Use a{' '}
                <InlineChip>BUNQUEUE_TOKEN</InlineChip> if the server has one.
              </p>
              <McpCodeBlock code={TCP_CONFIG} />
            </Card>
          </div>

          <Card>
            <CardHeader title="Where to put it" />
            <p className="mb-3 text-sm text-muted">
              Add the JSON above to your MCP client config (for Claude Desktop, its{' '}
              <span className="font-mono text-fg">claude_desktop_config.json</span>). For Claude
              Code, register it from the CLI:
            </p>
            <McpCodeBlock code={CLI_ADD} />
          </Card>
        </>
      ) : (
        <Card className="min-w-0">
          <CardHeader title="Streamable HTTP transport" />
          <p className="mb-4 text-sm text-muted">
            Serve MCP over HTTP with <InlineChip>BUNQUEUE_MCP_TRANSPORT=http</InlineChip>. Binding a
            non-loopback <InlineChip>BUNQUEUE_MCP_HTTP_HOST</InlineChip> requires{' '}
            <InlineChip>BUNQUEUE_MCP_HTTP_TOKEN</InlineChip>. Configure browser origins with{' '}
            <InlineChip>BUNQUEUE_MCP_HTTP_ALLOWED_ORIGINS</InlineChip>.
          </p>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ['Host (BUNQUEUE_MCP_HTTP_HOST)', 'host'],
                ['Port (BUNQUEUE_MCP_HTTP_PORT)', 'port'],
                ['Path (BUNQUEUE_MCP_HTTP_PATH)', 'path'],
                ['Bearer token (BUNQUEUE_MCP_HTTP_TOKEN)', 'token'],
                ['Allowed origins (BUNQUEUE_MCP_HTTP_ALLOWED_ORIGINS)', 'allowedOrigins'],
                ['Workflow SQLite DB (BUNQUEUE_MCP_WORKFLOW_DB)', 'workflowDb'],
                [
                  'Workflow PostgreSQL URL (BUNQUEUE_MCP_WORKFLOW_POSTGRES_URL)',
                  'workflowPostgresUrl',
                ],
                [
                  'Workflow PG namespace (BUNQUEUE_MCP_WORKFLOW_POSTGRES_NAMESPACE)',
                  'workflowPostgresNamespace',
                ],
              ] as const
            ).map(([label, key]) => (
              <label key={key} className="text-xs text-faint">
                {label}
                <input
                  type="text"
                  value={httpOpts[key]}
                  onChange={(event) => patch({ [key]: event.target.value })}
                  className={`mt-1 block h-8 w-full rounded-md border border-line bg-surface-2 px-2.5 font-mono text-xs text-fg ${FOCUS_RING}`}
                />
              </label>
            ))}
          </div>
          {httpOpts.workflowDb.trim() && httpOpts.workflowPostgresUrl.trim() && (
            <p role="alert" className="mb-3 text-xs text-warning">
              BUNQUEUE_MCP_WORKFLOW_DB and BUNQUEUE_MCP_WORKFLOW_POSTGRES_URL are mutually
              exclusive; clear SQLite DB to emit the PostgreSQL workflow store configuration.
            </p>
          )}
          <div className="mb-4 flex flex-wrap gap-4 text-xs text-muted">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={httpOpts.confirmDestructive}
                onChange={(event) => patch({ confirmDestructive: event.target.checked })}
              />
              <InlineChip>BUNQUEUE_MCP_CONFIRM=destructive</InlineChip>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={httpOpts.agentProfile}
                onChange={(event) => patch({ agentProfile: event.target.checked })}
              />
              <InlineChip>BUNQUEUE_MCP_PROFILE=agent</InlineChip>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={httpOpts.allowPrivateUrls}
                onChange={(event) => patch({ allowPrivateUrls: event.target.checked })}
              />
              <InlineChip>BUNQUEUE_MCP_ALLOW_PRIVATE_URLS=true</InlineChip>
              lets HTTP handlers call loopback and private addresses
            </label>
          </div>
          <McpCodeBlock code={buildStreamableHttpCommand(httpOpts)} />
        </Card>
      )}
    </div>
  );
}
