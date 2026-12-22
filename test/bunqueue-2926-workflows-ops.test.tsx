import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { ServerConfig } from '../agent/manager';
import {
  workflowExecutionPostgres,
  workflowExecutionsPostgres,
  workflowStatsPostgres,
} from '../agent/workflow/postgresRead';
import type { WorkflowRuntimePort } from '../agent/workflow/runtime';
import { configuredWorkflowPostgres } from '../agent/workflow/runtimeConfig';
import { routeWorkflowRuntimeRequest } from '../agent/workflow/runtimeRoutes';
import { assertWorkflowRow } from '../agent/workflow/validation';
import type { WorkflowControlRepository } from '../src/features/workflows/application/WorkflowControlRepository';
import { bqWorkflowControlRepository } from '../src/features/workflows/infrastructure/bqWorkflowControlRepository';
import {
  WorkflowCancelControl,
  WorkflowRuntimeBadge,
  WorkflowStartOptionsFields,
} from '../src/features/workflows/ui/WorkflowCancelControl';
import { ensureDom, settle } from './domSetup';
import { Packr } from './legacy-msgpack.helpers';

const packr = new Packr({ structuredClone: true });
const realConfirm = window.confirm;
const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(element));
  return host;
}

const baseConfig: ServerConfig = {
  command: 'bunqueue',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: '/tmp/test.db',
  extraEnv: { BUNQUEUE_WORKFLOW_MODULE: '/tmp/wf.ts' },
};

beforeEach(() => {
  ensureDom();
  window.confirm = () => true;
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  window.confirm = realConfirm;
  globalThis.fetch = realFetch;
});

describe('Bunqueue 2.9.26 Workflow Engine v2, cancel, health & PG backend', () => {
  test('accepts cancelled workflow state and projects Schema v2 metadata fields', () => {
    const summary = assertWorkflowRow({
      id: 'wf-cancel-1',
      workflow_name: 'billing',
      state: 'cancelled',
      current_node_index: 2,
      created_at: 1000,
      updated_at: 2500,
      needs_rollback: 1,
      idempotency_key: 'idem-abc',
      definition_hash: 'sha256:v2',
      meta: packr.pack({
        deadlineAt: 9999,
        cancelled: true,
        waitEvent: 'payment.confirmed',
        sleepWakeAt: 4444,
        failureReason: 'cancelled by operator',
      }),
    });
    expect(summary).toMatchObject({
      id: 'wf-cancel-1',
      state: 'cancelled',
      idempotencyKey: 'idem-abc',
      definitionHash: 'sha256:v2',
      deadlineAt: 9999,
      cancelled: true,
      needsRollback: true,
      waitEvent: 'payment.confirmed',
      sleepWakeAt: 4444,
      failureReason: 'cancelled by operator',
    });
  });

  test('routes start options, cancel, health, and cancelled retention states', async () => {
    const calls: unknown[] = [];
    const runtime: WorkflowRuntimePort = {
      status: async () => ({ configured: true, ready: true, workflowNames: ['billing'] }),
      initialize: async () => ({ configured: true, ready: true, workflowNames: ['billing'] }),
      reload: async () => ({ configured: true, ready: true, workflowNames: ['billing'] }),
      start: async (_cfg, name, input, opts) => {
        calls.push(['start', name, input, opts]);
        return { id: 'custom-1', workflowName: name, deduplicated: false };
      },
      cancel: async (_cfg, id, opts) => {
        calls.push(['cancel', id, opts]);
        return { cancelled: true, state: 'cancelled' };
      },
      health: async () => {
        calls.push(['health']);
        return { healthy: true, backend: 'postgres', inFlightNodes: 2 };
      },
      signal: async () => undefined,
      recover: async () => ({ total: 0 }),
      resumeCompensation: async () => undefined,
      abandonCompensation: async () => undefined,
      archive: async (_cfg, _age, states) => {
        calls.push(['archive', states]);
        return 1;
      },
      cleanup: async () => 0,
      close: async () => undefined,
    };

    const req = (path: string, method: string, body?: unknown) =>
      routeWorkflowRuntimeRequest(
        new Request(`http://agent${path}?target=%2Fapi`, {
          method,
          headers: body ? { 'Content-Type': 'application/json' } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        }),
        path,
        method,
        baseConfig,
        runtime,
        true
      );

    await req('/workflows/start', 'POST', {
      workflowName: 'billing',
      input: { a: 1 },
      idempotencyKey: 'k-1',
      executionId: 'custom-1',
      timeoutMs: 30_000,
    });
    const cancelRes = await req('/workflows/custom-1/cancel', 'POST', {
      reason: 'ops',
      compensate: false,
    });
    const healthRes = await req('/workflows/runtime/health', 'GET');
    await req('/workflows/archive', 'POST', { maxAgeMs: 0, states: ['completed', 'cancelled'] });

    expect(cancelRes?.body).toEqual({ ok: true, result: { cancelled: true, state: 'cancelled' } });
    expect(healthRes?.body).toMatchObject({
      ok: true,
      result: { healthy: true, backend: 'postgres' },
    });
    expect(calls).toEqual([
      [
        'start',
        'billing',
        { a: 1 },
        { idempotencyKey: 'k-1', executionId: 'custom-1', timeoutMs: 30_000 },
      ],
      ['cancel', 'custom-1', { reason: 'ops', compensate: false }],
      ['health'],
      ['archive', ['completed', 'cancelled']],
    ]);
  });

  test('validates PG workflow config and fails cleanly on invalid PG read inputs', async () => {
    expect(
      configuredWorkflowPostgres({
        ...baseConfig,
        extraEnv: {
          BUNQUEUE_WORKFLOW_POSTGRES_URL: 'postgresql://user:pass@localhost:5432/bq',
          BUNQUEUE_WORKFLOW_POSTGRES_NAMESPACE: 'prod',
        },
      })
    ).toEqual({ url: 'postgresql://user:pass@localhost:5432/bq', namespace: 'prod' });

    expect(() =>
      configuredWorkflowPostgres({
        ...baseConfig,
        extraEnv: { BUNQUEUE_WORKFLOW_POSTGRES_URL: 'mysql://bad' },
      })
    ).toThrow('postgres://');

    const badPg = { url: 'postgres://127.0.0.1:1/none', namespace: 'default' };
    await expect(workflowExecutionsPostgres(badPg, { limit: 999 })).rejects.toThrow(
      'Workflow limit'
    );
    await expect(workflowExecutionPostgres(badPg, '')).rejects.toThrow('Workflow execution id');
    const fakePg = (responses: unknown[]) => {
      let i = 0;
      const sql = (() => Promise.resolve(responses[i++] ?? [])) as unknown as import('bun').SQL;
      return <T,>(_pg: unknown, op: (s: import('bun').SQL, ns: string) => Promise<T>) =>
        op(sql, 'prod');
    };
    const emptyStats = await workflowStatsPostgres(badPg, fakePg([[{ reg: null }]]));
    expect(emptyStats.available).toBe(false);
    const fullStats = await workflowStatsPostgres(
      badPg,
      fakePg([
        [{ reg: 'bunqueue_workflow_executions' }],
        [{ reg: 'bunqueue_workflow_executions_archive' }],
        [
          { state: 'running', cnt: '2' },
          { state: 'cancelled', cnt: '1' },
        ],
        [{ workflow_name: 'billing' }],
        [{ cnt: '4' }],
      ])
    );
    expect(fullStats).toMatchObject({ available: true, activeTotal: 3, archiveTotal: 4 });
    const row = {
      id: 'pg-wf-1',
      workflow_name: 'billing',
      state: 'cancelled',
      current_node_index: 1,
      created_at: '1000',
      updated_at: '2000',
      archived_at: '3000',
      meta: packr.pack({ cancelled: true, committedAt: 1, decisions: { branch: 'a' } }),
      needs_rollback: true,
      idempotency_key: 'idem-pg',
      definition_hash: 'h1',
      input: packr.pack({ ok: true }),
      steps: packr.pack({ s1: { status: 'completed', wakeAt: 2500 } }),
      resolved_steps: packr.pack(['s1']),
      signals: packr.pack({ approved: true }),
    };
    const listed = await workflowExecutionsPostgres(
      badPg,
      { kind: 'archive', state: 'cancelled' },
      fakePg([[{ reg: 'bunqueue_workflow_executions_archive' }], [row], [{ cnt: '1' }]])
    );
    expect(listed.total).toBe(1);
    expect(listed.executions[0]).toMatchObject({ id: 'pg-wf-1', idempotencyKey: 'idem-pg' });
    const detail = await workflowExecutionPostgres(
      badPg,
      'pg-wf-1',
      'active',
      fakePg([[{ reg: 'bunqueue_workflow_executions' }], [row]])
    );
    expect(detail).toMatchObject({ id: 'pg-wf-1', input: { ok: true }, committedAt: 1 });
  });

  test('wires WorkflowCancelControl, WorkflowStartOptionsFields, and client cancel/health', async () => {
    const sent: Array<{ url: string; method?: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ url: String(input), method: init?.method });
      return Response.json({ ok: true, result: { cancelled: true, state: 'cancelled' } });
    }) as typeof fetch;

    await bqWorkflowControlRepository.cancel?.('wf-9', { reason: 'stop', compensate: true });
    await bqWorkflowControlRepository.health?.();
    expect(sent[0].url).toContain('/workflows/wf-9/cancel');
    expect(sent[1].url).toContain('/workflows/runtime/health');

    let cancelledId = '';
    const repo = {
      cancel: async (id: string) => {
        cancelledId = id;
        return { cancelled: true, state: 'cancelled' };
      },
    } as unknown as WorkflowControlRepository;
    const host = mount(
      createElement(
        'div',
        null,
        createElement(WorkflowRuntimeBadge, { ready: true, configured: true, unavailable: false }),
        createElement(WorkflowStartOptionsFields, {
          idempotencyKey: '',
          executionId: '',
          timeoutMs: '',
          onIdempotencyKey: () => undefined,
          onExecutionId: () => undefined,
          onTimeoutMs: () => undefined,
        }),
        createElement(WorkflowCancelControl, { repository: repo, executionId: 'wf-live-1' })
      )
    );
    const cancelBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Cancel execution')
    );
    act(() => cancelBtn?.click());
    await settle(5);
    expect(cancelledId).toBe('wf-live-1');
  });
});
