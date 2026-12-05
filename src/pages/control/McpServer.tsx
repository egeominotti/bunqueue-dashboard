import type { ReactNode } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import {
  MCP_CATEGORIES,
  MCP_OPT_IN_DYNAMIC_TOOLS,
  MCP_OPT_IN_WORKFLOW_TOOLS,
  MCP_PROMPTS,
  MCP_RESOURCE_TEMPLATES,
  MCP_RESOURCES,
} from './mcp/catalog';
import { McpCodeBlock, McpTransportSetup } from './mcp/McpTransportSetup';
import { MCP_DOCTOR_CMD, MCP_INSTALL } from './mcp/setup';

/**
 * MCP Server — a setup and reference page for bunqueue's Model Context Protocol
 * server (`bunqueue-mcp`). That server is a separate process (stdio by default,
 * or opt-in Streamable HTTP) exposing the queue to AI agents; it is NOT part of
 * the HTTP admin API this dashboard drives, so this page is a setup and
 * reference guide rather than a live monitor.
 */

const CATEGORIES = MCP_CATEGORIES.map((category) => ({
  name: category.name,
  count: category.tools.length,
  examples: category.tools,
}));

const RESOURCES = [...MCP_RESOURCES, ...MCP_RESOURCE_TEMPLATES];
const TOOL_COUNT = CATEGORIES.reduce((sum, category) => sum + category.count, 0);

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="max-w-full break-all rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.786rem] text-muted">
      {children}
    </span>
  );
}

export function McpServer() {
  return (
    <div className="min-w-0 overflow-x-hidden">
      <PageHeader
        title="MCP Server"
        description="Connect Bunqueue to AI agents (Claude Desktop, Claude Code) over stdio or Streamable HTTP."
        actions={
          <a
            href="https://egeominotti.github.io/bunqueue-dashboard/docs/guide/mcp"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-line px-3 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Docs
          </a>
        }
      />

      <Card className="mb-6">
        <p className="text-sm leading-relaxed text-muted">
          bunqueue ships a Model Context Protocol server,{' '}
          <span className="font-mono text-fg">bunqueue-mcp</span>, that lets an AI agent drive the
          queue with tools, resources, and prompts. It runs as a separate{' '}
          <span className="text-fg">stdio</span> process by default or as an opt-in{' '}
          <span className="text-fg">Streamable HTTP</span> server (
          <Chip>BUNQUEUE_MCP_TRANSPORT=http</Chip>), so this page is a setup and reference guide
          rather than a live monitor. It needs the optional peer dependency{' '}
          <span className="font-mono text-fg">@modelcontextprotocol/sdk</span>.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-warning">
          The upstream MCP includes destructive Cancel, Discard, Drain, Obliterate, DLQ Retry and
          DLQ Purge tools. They bypass this dashboard's flow-safety gates and have no atomic
          reverse-dependency or job-generation precondition. Enable{' '}
          <Chip>BUNQUEUE_MCP_CONFIRM=destructive</Chip> to guard destructive calls and grant MCP
          write access only after independently proving the workload is not flow-linked.
        </p>
      </Card>

      <Card className="mb-6">
        <CardHeader title="Install the MCP runtime" />
        <p className="mb-3 text-sm text-muted">
          Create a dedicated directory, install both packages, then replace the absolute path in the
          client configuration below. TCP mode connects to the existing broker.
        </p>
        <McpCodeBlock code={MCP_INSTALL} />
      </Card>

      <Card className="mb-6">
        <CardHeader title="Safety, profiles & diagnostics" />
        <dl className="grid gap-3 text-xs sm:grid-cols-2">
          <div>
            <dt className="mb-1">
              <Chip>BUNQUEUE_MCP_CONFIRM=destructive</Chip>
            </dt>
            <dd className="text-muted">
              Requires explicit confirmation before executing destructive queue, job, or DLQ tools.
            </dd>
          </div>
          <div>
            <dt className="mb-1">
              <Chip>BUNQUEUE_MCP_PROFILE=agent</Chip>
            </dt>
            <dd className="text-muted">
              Enables compact agent defaults including dynamic toolset disclosure (
              <Chip>BUNQUEUE_MCP_TOOLSETS=dynamic</Chip>).
            </dd>
          </div>
          <div>
            <dt className="mb-1">
              <Chip>BUNQUEUE_MCP_WORKFLOW_DB</Chip> /{' '}
              <Chip>BUNQUEUE_MCP_WORKFLOW_POSTGRES_URL</Chip>
            </dt>
            <dd className="text-muted">
              Points at either the SQLite or PostgreSQL Workflow Engine store (mutually exclusive,
              zero-DDL fail-closed) to register workflow inspection and signal tools. Pair PG with{' '}
              <Chip>BUNQUEUE_MCP_WORKFLOW_POSTGRES_NAMESPACE</Chip>.
            </dd>
          </div>
          <div>
            <dt className="mb-1">
              <Chip>{MCP_DOCTOR_CMD}</Chip>
            </dt>
            <dd className="text-muted">
              Verifies package wiring, transport settings, and broker connectivity in JSON before
              attaching an agent.
            </dd>
          </div>
        </dl>
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Tools" value={String(TOOL_COUNT)} />
        <StatCard label="Categories" value={String(CATEGORIES.length)} />
        <StatCard label="Resources" value={String(RESOURCES.length)} />
        <StatCard label="Prompts" value={String(MCP_PROMPTS.length)} />
      </div>

      <McpTransportSetup />

      <Card className="mb-6">
        <CardHeader
          title="Tools"
          action={<span className="text-xs text-faint">{TOOL_COUNT} total</span>}
        />
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.map((c) => (
            <div key={c.name}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-fg">{c.name}</span>
                <span className="text-xs text-faint">{c.count}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {c.examples.map((e) => (
                  <Chip key={e}>{e}</Chip>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-faint">
          Every default tool name is prefixed <span className="font-mono">bunqueue_</span> (examples
          above drop it). Default inventory totals {TOOL_COUNT}.
        </p>

        <div className="mt-5 grid gap-4 border-t border-line pt-4 lg:grid-cols-2">
          <div>
            <div className="mb-1.5 text-sm font-medium text-fg">
              Opt-in workflow tools (<Chip>BUNQUEUE_MCP_WORKFLOW_DB</Chip>)
            </div>
            <div className="flex flex-wrap gap-1">
              {MCP_OPT_IN_WORKFLOW_TOOLS.map((tool) => (
                <Chip key={tool}>{tool}</Chip>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-sm font-medium text-fg">
              Opt-in dynamic toolset tools (<Chip>BUNQUEUE_MCP_PROFILE=agent</Chip> /{' '}
              <Chip>BUNQUEUE_MCP_TOOLSETS=dynamic</Chip>)
            </div>
            <div className="flex flex-wrap gap-1">
              {MCP_OPT_IN_DYNAMIC_TOOLS.map((tool) => (
                <Chip key={tool}>{tool}</Chip>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Resources"
            action={<span className="text-xs text-faint">{RESOURCES.length}</span>}
          />
          <div className="flex flex-wrap gap-2">
            {RESOURCES.map((r) => (
              <Chip key={r}>{r}</Chip>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Prompts"
            action={<span className="text-xs text-faint">{MCP_PROMPTS.length}</span>}
          />
          <div className="flex flex-wrap gap-2">
            {MCP_PROMPTS.map((p) => (
              <Chip key={p}>{p}</Chip>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
