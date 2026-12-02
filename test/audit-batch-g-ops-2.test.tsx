import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { useToastStore } from '../src/components/dashboard/stores/toastStore';
import { Diagnostics } from '../src/pages/control/Diagnostics';
import { buildWebhookBody, Webhooks } from '../src/pages/control/Webhooks';
import { WorkersPro } from '../src/pages/control/WorkersPro';
import {
  button,
  click,
  deferred,
  installStableFixHooks,
  json,
  refocus,
  render,
  settle,
  waitFor,
} from './control-pages-stable-fixes.helpers';

installStableFixHooks();
const realFetch = globalThis.fetch;
const realConfirm = window.confirm;

beforeEach(() => {
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
  useToastStore.setState({ toasts: [] });
  window.confirm = () => true;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  window.confirm = realConfirm;
});

describe('Batch G Section 6 — Webhooks, Workers, Diagnostics', () => {
  test('Webhooks rejects ./.. queues, disables Toggle during removal, surfaces busy feedback, adds role=alert and url title', async () => {
    expect(buildWebhookBody('https://example.com', ['job.failed'], '.', '').ok).toBe(false);
    expect(buildWebhookBody('https://example.com', ['job.failed'], '..', '').ok).toBe(false);
    const del = deferred<Response>();
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        return Promise.resolve(
          json({
            ok: true,
            data: {
              webhooks: [
                {
                  id: 'w1',
                  url: 'https://example.test/a',
                  events: ['job.completed'],
                  enabled: true,
                  successCount: 0,
                  failureCount: 0,
                  lastTriggered: null,
                  queue: null,
                  createdAt: 1,
                },
                {
                  id: 'w2',
                  url: 'https://example.test/b',
                  events: ['job.completed'],
                  enabled: true,
                  successCount: 0,
                  failureCount: 0,
                  lastTriggered: null,
                  queue: null,
                  createdAt: 2,
                },
              ],
            },
          })
        );
      }
      return del.promise;
    }) as typeof fetch;

    const view = render(createElement(Webhooks));
    await waitFor(() => view.host.querySelector('td[title="https://example.test/a"]') !== null);
    expect(view.host.querySelector('td[title="https://example.test/a"]')).not.toBeNull();
    click(button(view.host, 'Add webhook'));
    expect(view.host.querySelector('[role="alert"]')).not.toBeNull();

    const removes = [
      ...view.host.querySelectorAll<HTMLButtonElement>('button[aria-label="Remove webhook"]'),
    ];
    click(removes[0]);
    await settle(5);
    expect(view.host.querySelector<HTMLButtonElement>('button[role="switch"]')?.disabled).toBe(
      true
    );
    click(removes[1]);
    await settle(5);
    expect(view.host.querySelector('[role="alert"]')?.textContent?.toLowerCase()).toContain(
      'progress'
    );
    del.resolve(json({ ok: true }));
    await settle(15);
    view.unmount();
  });

  test('WorkersPro adds aria-sort, light contrast on Active column, and role on status/alert message', async () => {
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'DELETE') {
        return Promise.resolve(json({ ok: false, error: 'gone' }, 500));
      }
      return Promise.resolve(
        json({
          ok: true,
          data: {
            workers: [
              {
                id: 'wk-1',
                name: 'wk',
                queues: ['q'],
                concurrency: 1,
                hostname: 'h',
                pid: 1,
                status: 'stale',
                registeredAt: 1,
                lastSeen: 2,
                activeJobs: 0,
                processedJobs: 1,
                failedJobs: 2,
                currentJob: null,
                uptime: 1,
              },
            ],
          },
        })
      );
    }) as typeof fetch;
    const view = render(createElement(WorkersPro));
    await waitFor(() => view.host.textContent?.includes('wk-1') === true);
    const th = button(view.host, 'Failed').closest('th');
    expect(th?.getAttribute('aria-sort')).toBe('none');
    click(button(view.host, 'Failed'));
    expect(th?.getAttribute('aria-sort')).toBe('descending');
    expect(view.host.innerHTML).toContain('light:text-blue-700');
    click(
      view.host.querySelector(
        'button[aria-label="Remove stale registry record for worker wk-1"]'
      ) as HTMLElement
    );
    await waitFor(
      () => view.host.querySelector('[role="alert"]')?.textContent?.includes('gone') === true
    );
    view.unmount();
  });

  test('Diagnostics shows Degraded disk error, preserves telemetry on total failure, keeps heap during refresh, validates GC, and aborts ping/heap', async () => {
    let failAll = false;
    let pingSignal: AbortSignal | undefined;
    let heapCalls = 0;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path === '/ping') {
        pingSignal = init?.signal ?? undefined;
        return deferred<Response>().promise;
      }
      if (path === '/gc') return Promise.resolve(json({ ok: true }));
      if (path === '/heapstats') {
        heapCalls += 1;
        return heapCalls === 1
          ? Promise.resolve(
              json({
                ok: true,
                memory: { rss: 1, heapUsed: 1, heapTotal: 1 },
                heap: { objectCount: 42, protectedCount: 1, globalCount: 2 },
                collections: {},
                topObjectTypes: [],
              })
            )
          : deferred<Response>().promise;
      }
      if (failAll) return Promise.reject(new Error('offline'));
      if (path === '/health') {
        return Promise.resolve(
          json({
            ok: true,
            status: 'healthy',
            version: '2.9.23',
            uptime: 60,
            memory: { heapUsed: 1, heapTotal: 2, rss: 3 },
            connections: { tcp: 1, ws: 0, sse: 0 },
          })
        );
      }
      if (path === '/storage') {
        return Promise.resolve(json({ ok: true, data: { diskFull: false, error: 'io warning' } }));
      }
      if (path === '/stats') {
        return Promise.resolve(
          json({
            ok: true,
            stats: { totalPushed: 5, totalPulled: 5, totalCompleted: 5, totalFailed: 0 },
          })
        );
      }
      if (path === '/healthz' || path === '/live') return Promise.resolve(new Response('OK'));
      if (path === '/ready') return Promise.resolve(json({ ok: true, ready: true }));
      return Promise.resolve(
        json({
          ok: true,
          metrics: { totalPushed: 5, totalPulled: 5, totalCompleted: 5, totalFailed: 0 },
        })
      );
    }) as typeof fetch;

    const view = render(createElement(Diagnostics));
    await waitFor(() => view.host.textContent?.includes('v2.9.23') === true);
    expect(view.host.textContent).toContain('Degraded');
    click(button(view.host, 'Compact (GC)'));
    await waitFor(
      () =>
        view.host.querySelector('[role="alert"]')?.textContent?.toLowerCase().includes('gc') ===
        true
    );
    click(button(view.host, 'Load'));
    await waitFor(() => view.host.textContent?.includes('42') === true);
    click(button(view.host, 'Refresh'));
    await settle(5);
    expect(view.host.textContent).toContain('42');

    failAll = true;
    refocus();
    await waitFor(() => view.host.textContent?.includes('Diagnostics refresh failed') === true);
    expect(view.host.textContent).toContain('v2.9.23');
    expect(view.host.textContent).not.toContain('Health unavailable');

    click(button(view.host, 'Ping'));
    await settle(5);
    expect(pingSignal?.aborted).toBe(false);
    view.unmount();
    expect(pingSignal?.aborted).toBe(true);
  });
});
