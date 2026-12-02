import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { demoApiResponse } from '../src/lib/demo/api';
import { createDemoQueueOperations } from '../src/lib/demo/queueOperations';
import { sseResponse } from '../src/lib/demo/responses';
import { demoWorkflowResponse } from '../src/lib/demo/workflows';
import { Dlq } from '../src/pages/Dlq';
import { ensureDom, settle } from './domSetup';

const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({
    baseUrl: 'http://srv-a.test',
    token: '',
    agentBaseUrl: 'http://agent.test',
    agentToken: '',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    baseUrl: '/api',
    token: '',
    agentBaseUrl: 'http://localhost:6800',
    agentToken: '',
    refreshMs: 3000,
  });
});

function mount(element: ReturnType<typeof createElement>): HTMLElement {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(element));
  return host;
}

describe('Batch 5 audit regressions — demo mode & classic pages', () => {
  test('Demo mode: /agent prefix, /workflows/runtime/initialize, /jobs/:id/children, jobs/dlq pagination, SSE filter/cancel, read-only queueOps', async () => {
    const prevHref = window.location.href;
    const prevWindowFetch = window.fetch;
    window.location.href = 'http://localhost:5173/';
    const demoMod = (await import(
      `${import.meta.dir}/../src/lib/demo/install.ts?real=audit-ops-demo-2`
    )) as { installDemo: () => () => void };
    const uninstall = demoMod.installDemo();
    try {
      const statusRes = await window.fetch('http://localhost:5173/agent/control/status');
      expect(await statusRes.json()).toMatchObject({ status: 'running', storageMode: 'sqlite' });

      expect(
        demoWorkflowResponse(['workflows', 'runtime', 'initialize'], '', 'POST')
      ).toMatchObject({
        ok: true,
        result: { ready: true },
      });
      expect(demoApiResponse('/jobs/flow-order-9a3f/children', 'GET', '')).toMatchObject({
        ok: true,
        data: { values: expect.any(Object) },
      });
      const page1 = demoApiResponse('/queues/emails/jobs/list', 'GET', '?limit=1&offset=1') as {
        jobs: unknown[];
      };
      expect(page1.jobs).toHaveLength(1);

      const flowSingle = await window.fetch('http://localhost:5173/agent/flows/results', {
        method: 'POST',
        body: JSON.stringify({ operation: 'getParentResult', parentId: 'flow-order-9a3f' }),
      });
      expect(await flowSingle.json()).toMatchObject({
        ok: true,
        result: { operation: 'getParentResult', parentId: 'flow-order-9a3f' },
      });

      const sse = sseResponse(undefined, 'reports');
      const reader = sse.body!.getReader();
      await reader.read();
      await reader.cancel();

      const queueOps = createDemoQueueOperations();
      const g1 = await queueOps(
        new Request(
          'http://demo/queue-operations/emails/groups?target=http://x&groupId=nonexistent-1'
        ),
        '/queue-operations/emails/groups'
      );
      expect(g1.status).toBe(200);
      expect(await g1.json()).toMatchObject({ ok: true, group: { jobs: 0 } });
    } finally {
      uninstall();
      window.fetch = prevWindowFetch;
      window.location.href = prevHref;
    }
  });

  test('Classic Dlq resets stale queue on connection switch', async () => {
    let blockB = false;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (blockB && url.startsWith('http://srv-b.test/')) return new Promise<Response>(() => {});
      if (url.includes('/dashboard/queues?')) {
        return Promise.resolve(
          Response.json({
            ok: true,
            total: 1,
            limit: 500,
            offset: 0,
            timestamp: 1,
            queues: [{ name: 'q-a', paused: false, waiting: 0, delayed: 0, active: 0, dlq: 1 }],
          })
        );
      }
      return Promise.resolve(Response.json({ ok: true, entries: [], total: 0 }));
    }) as typeof fetch;

    const host = mount(createElement(MemoryRouter, null, createElement(Dlq)));
    await settle(25);
    expect(host.textContent).toContain('q-a');
    blockB = true;
    act(() => useConnectionStore.setState({ baseUrl: 'http://srv-b.test' }));
    await settle(25);
    expect(host.textContent).toContain('Discovering queues');
  });
});
