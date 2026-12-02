import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { DiscoveryResults } from '../src/features/discovery/DiscoveryResults';
import type { DiscoveryRow } from '../src/features/discovery/model';
import { MetricHistory } from '../src/features/metric-history/MetricHistory';
import { DlqFilters } from '../src/pages/control/dlq/DlqProControls';
import { DlqProTable } from '../src/pages/control/dlq/DlqProTable';
import { MetricsPro } from '../src/pages/control/MetricsPro';
import { Webhooks } from '../src/pages/control/Webhooks';
import { Fleet } from '../src/pages/Fleet';
import { settle } from './domSetup';
import {
  json,
  mount,
  setupPolishTestEnv,
  teardownPolishTestEnv,
} from './ui-ux-pages-polish.helpers';

beforeEach(setupPolishTestEnv);
afterEach(teardownPolishTestEnv);

describe('Wave 3 U2 — MetricsPro, MetricHistory, DLQ, Webhooks, Fleet & Discovery polish', () => {
  test('MetricsPro links to /metrics/history and MetricHistory reads ?queue= & populates datalist on focus', async () => {
    const anchor = Math.floor(Date.now() / 60_000) * 60_000;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.endsWith('/queues/summary')) {
        return Promise.resolve(
          json([
            {
              name: 'billing',
              paused: false,
              counts: {
                waiting: 0,
                prioritized: 0,
                active: 0,
                completed: 1,
                failed: 0,
                delayed: 0,
              },
            },
          ])
        );
      }
      if (u.includes('/metrics')) {
        return Promise.resolve(
          json({
            ok: true,
            metrics: { meta: { count: 1, prevTS: anchor, prevCount: 1 }, data: [1], count: 1 },
          })
        );
      }
      return Promise.resolve(json({ ok: false }, 404));
    }) as typeof fetch;

    const mHost = mount(createElement(MemoryRouter, null, createElement(MetricsPro))).host;
    expect(mHost.querySelector('a[href="/metrics/history"]')).not.toBeNull();

    const hHost = mount(
      createElement(
        MemoryRouter,
        { initialEntries: ['/metrics/history?queue=billing'] },
        createElement(MetricHistory)
      )
    ).host;
    await settle(20);
    const mhInput = hHost.querySelector<HTMLInputElement>('input[name="metric-history-queue"]')!;
    expect(mhInput.value).toBe('billing');
    expect(hHost.textContent).toContain('billing · 1h');
    act(() => mhInput.focus());
    await settle(20);
    const listEl = document.getElementById(mhInput.getAttribute('list')!);
    expect(listEl?.querySelector('option[value="billing"]')).not.toBeNull();
  });

  test('DlqProTable, DlqFilters, Webhooks, Fleet & DiscoveryResults render CopyButtons, StatusBadge, pills & links', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.endsWith('/queues/summary')) {
        return Promise.resolve(
          json([
            {
              name: 'billing',
              paused: false,
              counts: {
                waiting: 0,
                prioritized: 0,
                active: 0,
                completed: 1,
                failed: 0,
                delayed: 0,
              },
            },
          ])
        );
      }
      if (u.endsWith('/webhooks')) {
        return Promise.resolve(
          json({
            ok: true,
            data: {
              webhooks: [
                {
                  id: 'wh-1',
                  url: 'https://hooks.test/cb',
                  events: ['job.completed', 'job.failed'],
                  queue: 'billing',
                  createdAt: 1_700_000_000_000,
                  lastTriggered: 1_700_000_005_000,
                  successCount: 3,
                  failureCount: 0,
                  enabled: true,
                },
              ],
            },
          })
        );
      }
      return Promise.resolve(json({ ok: true, status: 'healthy', version: '2.9.23' }));
    }) as typeof fetch;

    const dlqHost = mount(
      createElement(
        MemoryRouter,
        null,
        createElement(DlqProTable, {
          entries: [
            {
              job: { id: 'dlq-1', name: 'send' },
              enteredAt: 1_700_000_000_000,
              reason: 'max',
              error: 'boom',
            },
          ],
          expanded: new Set(['dlq-1-1700000000000']),
          onToggle: () => {},
        })
      )
    ).host;
    expect(dlqHost.querySelectorAll('button[aria-label="Copy to clipboard"]')).toHaveLength(2);
    expect(dlqHost.querySelector('td[title]')?.getAttribute('title')).toBeTruthy();

    let dlqSearch = 'dlq-1';
    const dlqFHost = mount(
      createElement(DlqFilters, {
        queue: 'q',
        queues: [{ name: 'q', dlq: 1 }],
        reason: 'all',
        reasons: [],
        sort: 'newest',
        search: dlqSearch,
        pageScoped: false,
        onQueue: () => {},
        onReason: () => {},
        onSort: () => {},
        onSearch: (v) => (dlqSearch = v),
        onExport: () => {},
      })
    ).host;
    act(() => dlqFHost.querySelector<HTMLButtonElement>('button[aria-label*="Clear"]')!.click());
    expect(dlqSearch).toBe('');

    const whHost = mount(createElement(MemoryRouter, null, createElement(Webhooks))).host;
    await settle(20);
    expect(whHost.querySelector('a[href="/queues/billing"]')?.textContent).toBe('billing');
    expect(whHost.querySelector('button[aria-label="Copy to clipboard"]')).not.toBeNull();
    expect(whHost.querySelectorAll('td span.font-mono').length).toBeGreaterThanOrEqual(2);
    const whQueue = whHost.querySelector<HTMLInputElement>('input[name="webhook-queue"]')!;
    act(() => whQueue.focus());
    await settle(20);
    const whList = document.getElementById(whQueue.getAttribute('list')!);
    expect(whList?.querySelector('option[value="billing"]')).not.toBeNull();

    const flHost = mount(createElement(MemoryRouter, null, createElement(Fleet))).host;
    expect(flHost.querySelector('[role="status"]')).not.toBeNull();
    expect(flHost.querySelector('a[href="/settings"]')?.textContent).toContain('Manage nodes');
    await settle(20);

    const discRow = {
      source: { id: 'default', name: 'Local', baseUrl: 'http://polish.test', agentBaseUrl: '' },
      queue: 'orders',
      state: 'failed',
      job: { id: 'disc-42', name: 'bill', priority: 1, createdAt: 1_700_000_000_000 },
    } as DiscoveryRow;
    const discHost = mount(
      createElement(
        MemoryRouter,
        null,
        createElement(DiscoveryResults, {
          report: {
            rows: [discRow],
            coverage: [],
            inspectedJobs: 1,
            scannedQueues: 1,
            requests: 1,
            matches: 1,
            partial: false,
            cancelled: false,
            limitsHit: [],
            elapsedMs: 1,
          },
        })
      )
    ).host;
    expect(discHost.querySelector('button[aria-label="Copy to clipboard"]')).not.toBeNull();
    expect(discHost.innerHTML).toContain('bg-red-500/10');
  });
});
