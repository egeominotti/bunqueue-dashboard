import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CompensationDetail } from '../src/features/workflows/ui/CompensationDetail';
import { WorkflowMetrics } from '../src/features/workflows/ui/WorkflowMetrics';
import { Alerts } from '../src/pages/Alerts';
import { priorityLabel } from '../src/pages/control/jobsPro/model';
import { LogsPro } from '../src/pages/control/LogsPro';
import { PerQueueMetrics } from '../src/pages/control/metrics/MetricsTables';
import { OverviewPro } from '../src/pages/control/OverviewPro';
import { QueuesOverview } from '../src/pages/control/QueuesOverview';
import { settle } from './domSetup';
import {
  json,
  mount,
  pressKey,
  setInput,
  setupPolishTestEnv,
  teardownPolishTestEnv,
} from './ui-ux-pages-polish.helpers';

beforeEach(setupPolishTestEnv);
afterEach(teardownPolishTestEnv);

function sseStream(frames: string[]): Response {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        for (const f of frames) c.enqueue(enc.encode(f));
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } }
  );
}

describe('Wave 3 U2 — WCAG contrast, Overview, Queues & Logs polish', () => {
  test('Alerts, priorityLabel, WorkflowMetrics, CompensationDetail & PerQueueMetrics use light-contrast classes', async () => {
    const { host: aHost } = mount(createElement(MemoryRouter, null, createElement(Alerts)));
    expect(aHost.innerHTML).not.toContain('text-amber-400/90');
    expect(aHost.innerHTML).toContain('text-warning');
    expect(priorityLabel(5).className).toContain('light:text-blue-700');

    const states = {
      running: 1,
      waiting: 0,
      completed: 0,
      failed: 0,
      compensating: 1,
      'compensation-stuck': 0,
    };
    const { host: wfHost } = mount(
      createElement(WorkflowMetrics, {
        stats: {
          ok: true,
          available: true,
          activeTotal: 2,
          archiveTotal: 0,
          workflowNames: [],
          states,
        },
      })
    );
    expect(wfHost.innerHTML).toContain('light:text-blue-700');
    expect(wfHost.innerHTML).toContain('light:text-violet-700');

    const { host: compHost } = mount(
      createElement(CompensationDetail, {
        id: 'exec-1',
        repository: {
          stats: async () => ({
            ok: true,
            available: true,
            activeTotal: 1,
            archiveTotal: 0,
            workflowNames: [],
            states,
          }),
          list: async () => ({
            ok: true,
            available: true,
            executions: [],
            total: 0,
            limit: 20,
            offset: 0,
          }),
          get: async () => ({
            ok: true,
            available: true,
            execution: {
              id: 'exec-1',
              workflowName: 'pay',
              state: 'compensating',
              currentNodeIndex: 0,
              createdAt: 1,
              updatedAt: 1,
              input: {},
              steps: {},
              signals: {},
            },
          }),
        },
        controlRepository: {
          runtime: async () => ({ ok: true, available: true, workflows: [] }),
          start: async () => ({ ok: true, id: '1' }),
          sendSignal: async () => ({ ok: true }),
          retryCompensation: async () => ({ ok: true }),
          skipCompensation: async () => ({ ok: true }),
          cleanupArchive: async () => ({ ok: true, deleted: 0 }),
        },
      })
    );
    await settle(15);
    expect(compHost.innerHTML).toContain('light:text-violet-700');

    const { host: pqHost } = mount(
      createElement(
        MemoryRouter,
        null,
        createElement(PerQueueMetrics, {
          rows: [
            {
              name: 'orders',
              paused: true,
              counts: {
                waiting: 1,
                prioritized: 2,
                active: 3,
                completed: 4,
                failed: 5,
                delayed: 0,
              },
            },
          ],
          total: 1,
          page: 0,
          pageSize: 15,
          onPage: () => {},
          empty: 'none',
        })
      )
    );
    expect(pqHost.innerHTML).toContain('light:text-orange-700');
    expect(pqHost.innerHTML).toContain('light:text-blue-700');
    expect(pqHost.querySelector('a[href="/queues/orders"]')?.textContent).toBe('orders');
  });

  test('OverviewPro links actionable StatCards & RecentActivity queue/jobId with light contrast', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('/events')) {
        return Promise.resolve(
          sseStream([
            `data: ${JSON.stringify({ connected: true })}\n\n`,
            `event: job:completed\ndata: ${JSON.stringify({ jobId: 'job-ov-1234', queue: 'orders', timestamp: Date.now() })}\n\n`,
          ])
        );
      }
      if (u.endsWith('/dashboard')) {
        return Promise.resolve(
          json({
            ok: true,
            timestamp: 1,
            stats: {
              waiting: 2,
              active: 1,
              delayed: 0,
              completed: 10,
              dlq: 3,
              totalPushed: 20,
              totalPulled: 12,
              totalCompleted: 10,
              totalFailed: 2,
              uptime: 60_000,
            },
            throughput: { pushPerSec: 1, pullPerSec: 1, completePerSec: 1, failPerSec: 0 },
            memory: { heapUsed: 16, heapTotal: 32, rss: 48 },
            crons: { total: 1, list: [] },
            workers: { total: 0, active: 0, list: [] },
            collections: {},
            latency: { averages: {}, percentiles: {} },
          })
        );
      }
      return Promise.resolve(
        json([
          {
            name: 'orders',
            paused: true,
            counts: { waiting: 2, prioritized: 4, active: 1, completed: 10, failed: 2, delayed: 0 },
          },
        ])
      );
    }) as typeof fetch;

    const { host } = mount(createElement(MemoryRouter, null, createElement(OverviewPro)));
    await settle(30);
    await settle(200);
    for (const href of [
      '/failures',
      '/dlq',
      '/jobs?status=active',
      '/jobs?status=waiting',
      '/queues',
      '/queues/orders',
      '/job?id=job-ov-1234',
    ]) {
      expect(host.querySelector(`a[href="${href}"]`)).not.toBeNull();
    }
    expect(host.innerHTML).toContain('light:text-orange-700');
    expect(host.innerHTML).toContain('light:text-blue-700');
  });

  test('QueuesOverview & LogsPro support / focus, clear button, Escape clear, r refresh & queue links', async () => {
    let fetches = 0;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('/events')) {
        return Promise.resolve(
          sseStream([
            `data: ${JSON.stringify({ connected: true })}\n\n`,
            `event: job:completed\ndata: ${JSON.stringify({ jobId: 'log-j1', queue: 'orders', timestamp: Date.now() })}\n\n`,
          ])
        );
      }
      fetches += 1;
      return Promise.resolve(
        json([
          {
            name: 'orders',
            paused: true,
            counts: { waiting: 1, prioritized: 2, active: 3, completed: 4, failed: 0, delayed: 0 },
          },
        ])
      );
    }) as typeof fetch;

    const qView = mount(createElement(MemoryRouter, null, createElement(QueuesOverview)));
    await settle(20);
    expect(qView.host.innerHTML).toContain('light:text-orange-700');
    expect(qView.host.innerHTML).toContain('light:text-blue-700');
    const qSearch = qView.host.querySelector<HTMLInputElement>('input[name="queue-filter"]')!;
    act(() => {
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: '/', bubbles: true }));
    });
    expect(document.activeElement === qSearch).toBe(true);
    setInput(qSearch, 'ord');
    act(() => qView.host.querySelector<HTMLButtonElement>('button[aria-label*="Clear"]')!.click());
    expect(qSearch.value).toBe('');
    setInput(qSearch, 'abc');
    pressKey(qSearch, 'Escape');
    expect(qSearch.value).toBe('');
    const before = fetches;
    qSearch.blur();
    act(() => {
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    });
    await settle(15);
    expect(fetches).toBeGreaterThan(before);
    qView.unmount();

    const lView = mount(createElement(MemoryRouter, null, createElement(LogsPro)));
    await settle(180);
    expect(lView.host.querySelectorAll('input')).toHaveLength(1);
    expect(lView.host.querySelector('a[href="/queues/orders"]')?.textContent).toBe('orders');
    const lSearch = lView.host.querySelector<HTMLInputElement>('input[name="activity-search"]')!;
    setInput(lSearch, 'orders');
    act(() => lView.host.querySelector<HTMLButtonElement>('button[aria-label*="Clear"]')!.click());
    expect(lSearch.value).toBe('');
  });
});
