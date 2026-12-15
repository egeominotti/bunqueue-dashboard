import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { type FlowOperationsPort, routeFlowRequest } from '../agent/flow/routes';
import type { ServerConfig } from '../agent/manager';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { flowStateStyle } from '../src/features/flows/domain/flowConstants';
import { bqFlowOperationsRepository } from '../src/features/flows/infrastructure/bqFlowOperationsRepository';
import { FlowDependencyConsole } from '../src/features/flows/ui/FlowDependencyConsole';
import { FlowInspector } from '../src/features/flows/ui/FlowInspector';
import { FlowJobToolkit } from '../src/features/flows/ui/FlowJobToolkit';
import { prometheusAlertRules } from '../src/features/monitoring/configuration';
import { Diagnostics } from '../src/pages/control/Diagnostics';
import * as catalog from '../src/pages/control/mcp/catalog';
import { McpServer } from '../src/pages/control/McpServer';
import * as h from './control-pages-stable-fixes.helpers';
import { changeControl } from './flow-operation-races.helpers';

h.installStableFixHooks();
const realFetch = globalThis.fetch;
const words = (s: string) => s.split(' ');
const cfg: ServerConfig = {
  command: 'bunqueue start',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: '/tmp/bq.db',
  extraEnv: {},
};

beforeEach(() =>
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: 'tok-a',
    agentToken: 'agent-a',
    refreshMs: 60_000,
  })
);
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('Bunqueue 2.9.23 Flow pagination, Diagnostics, MCP & Prometheus alerts', () => {
  test('Flow getDependencies pagination routes, console, inspector links, and 2.9.23 labels', async () => {
    const received: unknown[] = [];
    const ops = {
      inspect: async (_c: ServerConfig, _t: unknown, _op: string, depOpts?: unknown) => {
        received.push(depOpts);
        return { dependencies: { processed: {}, unprocessed: [] } };
      },
    } as unknown as FlowOperationsPort;
    const req = (q: string, op = 'getDependencies') =>
      routeFlowRequest(
        new Request(`http://agent/flows/jobs/j1/${op}?queueName=orders&target=%2Fapi${q}`),
        `/flows/jobs/j1/${op}`,
        'GET',
        cfg,
        true,
        { operations: ops }
      );
    const ok = await req(
      '&processedCursor=10&processedCount=25&unprocessedCursor=5&unprocessedCount=50'
    );
    expect(ok?.status).toBe(200);
    expect(received[0]).toEqual({
      processed: { cursor: 10, count: 25 },
      unprocessed: { cursor: 5, count: 50 },
    });
    await expect(req('&processedCount=1001')).rejects.toThrow('at most 1000');
    await expect(req('&processedCursor=0', 'getState')).rejects.toThrow('Unknown flow option');

    const urls: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      urls.push(String(input));
      return Promise.resolve(h.json({ ok: true, result: { dependencies: {} } }));
    }) as typeof fetch;
    const dc = h.render(
      createElement(FlowDependencyConsole, {
        repository: bqFlowOperationsRepository,
        initialTarget: { id: 'job-9', queueName: 'orders' },
      })
    );
    const setField = (label: string, val: string) =>
      changeControl(dc.host.querySelector(`input[aria-label="${label}"]`)!, val);
    for (const [label, val] of [
      ['Processed cursor', '4'],
      ['Processed count', '20'],
      ['Unprocessed cursor', '2'],
      ['Unprocessed count', '30'],
    ] as const) {
      setField(label, val);
    }
    h.click(h.button(dc.host, 'getDependencies'));
    await h.settle(10);
    expect(urls[0]).toContain(
      'processedCursor=4&processedCount=20&unprocessedCursor=2&unprocessedCount=30'
    );
    setField('Processed count', '1001');
    h.click(h.button(dc.host, 'getDependencies'));
    expect(dc.host.querySelector('[role="alert"]')?.textContent).toContain('at most 1000');

    expect(flowStateStyle('active')).toContain('light:text-blue-700');
    expect(flowStateStyle('waiting-children')).toContain('light:text-cyan-700');
    const jobs = new Map([
      ['j-1', { id: 'j-1', queue: 'orders/v1', state: 'active', parentId: 'p-1' } as never],
    ]);
    const graph = {
      jobs,
      edges: [],
      truncated: false,
      failed: 0,
      failures: new Map<string, string>(),
      issues: [],
      policyNotes: [],
      cycle: null,
      limitations: [],
    };
    const insp = h.render(
      createElement(MemoryRouter, {}, createElement(FlowInspector, { graph, selected: 'j-1' }))
    );
    for (const sel of [
      'button[aria-label="Copy to clipboard"]',
      'a[href="/queues/orders%2Fv1"]',
      'a[href="/job?id=p-1"]',
    ]) {
      expect(insp.host.querySelector(sel)).not.toBeNull();
    }
    const tk = h.render(createElement(FlowJobToolkit));
    expect(tk.host.textContent).toContain('durable mutations from Bunqueue.');
    expect(tk.host.textContent).not.toContain('2.9.');
  });

  test('Diagnostics TCP/CLI tips, McpServer 2.9.23 HTTP/opt-in parity, and Prometheus alerts', async () => {
    const totals = { totalPushed: 1, totalPulled: 1, totalCompleted: 1, totalFailed: 0 };
    const health = {
      ok: true,
      status: 'healthy',
      version: '2.9.23',
      uptime: 120,
      memory: { heapUsed: 1, heapTotal: 2, rss: 3 },
      connections: { tcp: 7, ws: 2, sse: 3 },
    };
    const routes: Record<string, () => Response> = {
      '/health': () => h.json(health),
      '/storage': () => h.json({ ok: true, data: { diskFull: false } }),
      '/stats': () => h.json({ ok: true, stats: totals }),
      '/healthz': () => new Response('OK'),
      '/live': () => new Response('OK'),
      '/ready': () => h.json({ ok: true, ready: true }),
    };
    globalThis.fetch = ((input: RequestInfo | URL) =>
      Promise.resolve(
        (routes[new URL(String(input)).pathname] ?? (() => h.json({ ok: true, metrics: totals })))()
      )) as typeof fetch;

    const diag = h.render(createElement(Diagnostics));
    await h.settle(20);
    for (const s of ['TCP clients7', 'bunqueue doctor --json', 'bunqueue healthcheck']) {
      expect(diag.host.textContent).toContain(s);
    }
    expect(catalog.MCP_PROMPTS).toHaveLength(3);
    expect([...catalog.MCP_OPT_IN_WORKFLOW_TOOLS, ...catalog.MCP_OPT_IN_DYNAMIC_TOOLS]).toEqual(
      words(
        'bunqueue_list_workflow_executions bunqueue_get_workflow_execution bunqueue_signal_workflow bunqueue_enable_toolsets bunqueue_call_tool bunqueue_find_tools'
      )
    );
    const mcp = h.render(createElement(McpServer));
    expect(mcp.host.textContent).not.toContain('verify the register_worker response');
    expect(mcp.host.textContent).not.toMatch(/\b2\.9\.[34](?!\d)/);
    for (const t of words(
      'BUNQUEUE_MCP_CONFIRM=destructive BUNQUEUE_MCP_PROFILE=agent BUNQUEUE_MCP_WORKFLOW_DB'
    )) {
      expect(mcp.host.textContent).toContain(t);
    }
    expect(mcp.host.textContent).toContain('bunqueue-mcp --doctor --json');
    h.click(h.button(mcp.host, 'Streamable HTTP'));
    for (const tok of words(
      'BUNQUEUE_MCP_TRANSPORT=http BUNQUEUE_MCP_HTTP_HOST BUNQUEUE_MCP_HTTP_PORT BUNQUEUE_MCP_HTTP_PATH BUNQUEUE_MCP_HTTP_TOKEN BUNQUEUE_MCP_HTTP_ALLOWED_ORIGINS'
    )) {
      expect(mcp.host.textContent).toContain(tok);
    }
    changeControl(mcp.host.querySelector('input[value="127.0.0.1"]')!, '0.0.0.0');
    expect(mcp.host.textContent).toContain('BUNQUEUE_MCP_HTTP_HOST=0.0.0.0');
    const parsed = Bun.YAML.parse(
      prometheusAlertRules({ url: 'https://queue.test/prometheus', jobName: 'prod' })
    ) as { groups: { rules: { expr: string }[] }[] };
    const exprs = parsed.groups.flatMap((g) => g.rules.map((r) => r.expr));
    for (const m of words(
      'bunqueue_backup_consecutive_failures{job="prod"} bunqueue_backup_failures_total{job="prod"} bunqueue_queue_metrics_omitted{job="prod"}'
    )) {
      expect(exprs.some((e) => e.includes(m))).toBe(true);
    }
    expect(exprs.length).toBeGreaterThanOrEqual(8);
  });
});
