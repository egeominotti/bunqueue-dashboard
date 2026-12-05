import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { CronPrimaryFields } from '../src/pages/control/cron/CronPrimaryFields';
import { CronTable } from '../src/pages/control/cron/CronTable';
import { useClampedPage } from '../src/pages/control/cron/hooks';
import { CronManager } from '../src/pages/control/CronManager';
import { DlqSummary } from '../src/pages/control/dlq/DlqProControls';
import { DlqControl } from '../src/pages/control/DlqControl';
import { DlqPro } from '../src/pages/control/DlqPro';
import { MCP_INSTALL } from '../src/pages/control/mcp/setup';
import { McpServer } from '../src/pages/control/McpServer';
import {
  button,
  byName,
  change,
  click,
  installStableFixHooks,
  json,
  refocus,
  render,
  settle,
  waitFor,
} from './control-pages-stable-fixes.helpers';
import { renderHook } from './domSetup';
import { cronValues } from './mutating-forms-fixes.helpers';

installStableFixHooks();
const realFetch = globalThis.fetch;
const realConfirm = window.confirm;
const realDateNow = Date.now;
const realCreateObjectURL = URL.createObjectURL;

beforeEach(() => {
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
  window.confirm = () => true;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  window.confirm = realConfirm;
  Date.now = realDateNow;
  URL.createObjectURL = realCreateObjectURL;
});

const queueRow = (name: string, dlq: number) => ({
  name,
  waiting: 0,
  active: 0,
  delayed: 0,
  dlq,
  paused: false,
});

const Loc = () => createElement('output', { 'data-testid': 'loc' }, useLocation().search);

describe('Batch G Section 6 — DLQ, Cron, MCP', () => {
  test('DlqPro & DlqControl isolate connKey, clear vanished/URL/search/expanded, preserve reason on stats error, and export job.attempts', async () => {
    const urls: string[] = [];
    const blobs: Blob[] = [];
    URL.createObjectURL = (blob: Blob) => {
      blobs.push(blob);
      return realCreateObjectURL(blob);
    };
    let queuesA = [queueRow('alpha', 30)];
    let statsFail = false;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('/dashboard/queues')) {
        const list =
          new URL(url).origin === 'http://server-a.test' ? queuesA : [queueRow('beta', 1)];
        return Promise.resolve(
          json({ ok: true, queues: list, total: list.length, limit: 500, offset: 0, timestamp: 1 })
        );
      }
      if (url.includes('/dlq/stats')) {
        return statsFail
          ? Promise.resolve(json({ ok: false, error: 'stats blip' }, 500))
          : Promise.resolve(
              json({ ok: true, stats: { byReason: { timeout: 30 }, pendingRetry: 0 } })
            );
      }
      if (url.includes('/dlq?')) {
        return Promise.resolve(
          json({
            ok: true,
            total: 30,
            entries: [
              {
                job: { id: 'j-1', queue: 'alpha', attempts: 4 },
                reason: 'timeout',
                error: 'err',
                enteredAt: 1000,
                attempts: [],
              },
            ],
          })
        );
      }
      return Promise.resolve(json({ ok: false, error: url }, 404));
    }) as typeof fetch;

    const view = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/dlq?queue=alpha'] },
        createElement(DlqPro),
        createElement(Loc)
      )
    );
    await waitFor(() => view.host.textContent?.includes('j-1') === true);
    click(button(view.host, 'Export page CSV'));
    await settle(2);
    expect(await blobs[0].text()).toContain(',4');

    change(byName(view.host, 'dlq-reason-filter'), 'timeout');
    change(byName(view.host, 'dlq-job-filter'), 'j-1');
    click(button(view.host, 'err'));
    expect(button(view.host, 'err').getAttribute('aria-expanded')).toBe('true');

    statsFail = true;
    refocus();
    await settle(15);
    expect(byName<HTMLSelectElement>(view.host, 'dlq-reason-filter').value).toBe('timeout');
    statsFail = false;

    click(button(view.host, 'Next'));
    await waitFor(
      () =>
        urls.some((u) => u.includes('offset=25')) && view.host.textContent?.includes('j-1') === true
    );
    expect(button(view.host, 'err').getAttribute('aria-expanded')).toBe('false');

    act(() => useConnectionStore.setState({ baseUrl: 'http://server-b.test' }));
    await waitFor(() => urls.some((u) => u.startsWith('http://server-b.test/queues/beta/dlq')));
    expect(urls.some((u) => u.startsWith('http://server-b.test/queues/alpha/'))).toBe(false);
    expect(view.host.querySelector('[data-testid="loc"]')?.textContent).toBe('');
    expect(byName<HTMLInputElement>(view.host, 'dlq-job-filter').value).toBe('');
    view.unmount();

    queuesA = [queueRow('alpha', 1)];
    useConnectionStore.setState({ baseUrl: 'http://server-a.test' });
    const v2 = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/dlq?queue=missing'] },
        createElement(DlqPro),
        createElement(Loc)
      )
    );
    await waitFor(() => byName<HTMLSelectElement>(v2.host, 'dlq-queue').value === 'alpha');
    expect(v2.host.querySelector('[data-testid="loc"]')?.textContent).toBe('');
    queuesA = [];
    refocus();
    await waitFor(() => byName<HTMLSelectElement>(v2.host, 'dlq-queue').value === '');
    v2.unmount();

    queuesA = [queueRow('alpha', 1)];
    urls.length = 0;
    const vc = render(createElement(MemoryRouter, null, createElement(DlqControl)));
    await waitFor(() => urls.some((u) => u.includes('server-a.test/queues/alpha/dlq')));
    act(() => useConnectionStore.setState({ baseUrl: 'http://server-b.test' }));
    await waitFor(() => urls.some((u) => u.includes('server-b.test/queues/beta/dlq')));
    expect(urls.some((u) => u.startsWith('http://server-b.test/queues/alpha/'))).toBe(false);
    vc.unmount();
  });

  test('DlqSummary Top Reason shows — while loading, Unavailable on failure, and No failures only with stats', () => {
    const base = { total: 0, discoveryError: false, healthy: true, queue: 'orders' };
    for (const [hasStats, statsUnavailable, expected] of [
      [false, false, '—'],
      [false, true, 'Unavailable'],
      [true, false, 'No failures'],
    ] as const) {
      const view = render(createElement(DlqSummary, { ...base, hasStats, statsUnavailable }));
      expect(view.host.textContent).toContain(expected);
      if (!hasStats) expect(view.host.textContent).not.toContain('No failures');
      view.unmount();
    }
  });

  test('CronManager forwards signal, uses role=alert, CronTable handles 0/empty, CronPrimaryFields refreshes anchor & avoids nested fieldset, useClampedPage clamps 0', async () => {
    let seenSignal: AbortSignal | undefined;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/crons') && (init?.method ?? 'GET') === 'GET') {
        seenSignal = init?.signal ?? undefined;
        return Promise.resolve(
          json({
            ok: true,
            crons: [
              {
                name: 'c1',
                queue: 'q',
                schedule: '',
                repeatEvery: 5000,
                nextRun: 0,
                executions: 0,
              },
            ],
          })
        );
      }
      return Promise.resolve(json({ ok: false, error: 'delete failed' }, 500));
    }) as typeof fetch;

    const view = render(createElement(CronManager));
    await waitFor(() => view.host.textContent?.includes('c1') === true);
    expect(seenSignal).toBeDefined();
    expect(view.host.textContent).toContain('every 5000ms');
    expect(view.host.textContent).not.toContain('1970');
    click(view.host.querySelector('button[aria-label="Delete cron c1"]') as HTMLElement);
    await waitFor(
      () =>
        view.host.querySelector('[role="alert"]')?.textContent?.includes('delete failed') === true
    );
    expect(view.host.querySelectorAll('fieldset fieldset')).toHaveLength(0);
    expect(byName(view.host, 'cron-expression').getAttribute('autocomplete')).toBe('off');
    view.unmount();
    expect(seenSignal?.aborted).toBe(true);

    const clamped = renderHook((n: number) => useClampedPage(n), 0);
    expect(clamped.result.current[0]).toBe(0);
    clamped.unmount();

    const table = render(
      createElement(CronTable, {
        crons: [
          {
            name: 't',
            queue: 'q',
            schedule: '',
            repeatEvery: 0,
            nextRun: 0,
            executions: 0,
            priority: 0,
            maxLimit: null,
            uniqueKey: null,
            timezone: null,
          },
        ],
        page: 0,
        removing: new Set(),
        onPageChange: () => {},
        onRemove: () => {},
      })
    );
    expect(table.host.textContent).not.toContain('1970');
    table.unmount();

    let now = Date.UTC(2026, 0, 1, 8, 0, 0);
    Date.now = () => now;
    const fields = render(
      createElement(CronPrimaryFields, { values: cronValues(), setValue: () => {} })
    );
    const before = fields.host.textContent ?? '';
    now = Date.UTC(2026, 0, 2, 8, 0, 0);
    change(byName(fields.host, 'cron-expression'), '0 10 * * *');
    await settle(5);
    expect(fields.host.textContent).not.toBe(before);
    fields.unmount();
  });

  test('McpServer lists both bunqueue@2.9.23 resource templates and setup exposes pinned install command', () => {
    const view = render(createElement(McpServer));
    expect(view.host.textContent).toContain('bunqueue://queue/{queue}');
    expect(view.host.textContent).toContain(
      'bunqueue://queue/{queue}/jobs/{state}/{offset}/{limit}'
    );
    expect(MCP_INSTALL).toMatch(/bunqueue@\d+\.\d+\.\d+/);
    view.unmount();
  });
});
