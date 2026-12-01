import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { FilterBar } from '../src/pages/control/database/FilterBar';
import { QueryRunner } from '../src/pages/control/database/QueryRunner';
import { DlqControl } from '../src/pages/control/DlqControl';
import { QueueControl } from '../src/pages/control/QueueControl';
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

describe('Batch 4 audit regressions — QueueControl, DlqControl & Database UI', () => {
  test('QueueControl does not treat null discovery as discovered on server switch', async () => {
    let blockB = false;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (blockB && url.startsWith('http://srv-b.test/dashboard/queues')) {
        return new Promise<Response>(() => {});
      }
      if (url.includes('/dashboard/queues?')) {
        return Promise.resolve(
          Response.json({
            ok: true,
            total: 1,
            limit: 500,
            offset: 0,
            timestamp: 1,
            queues: [
              { name: 'only-on-a', paused: false, waiting: 1, delayed: 0, active: 0, dlq: 0 },
            ],
          })
        );
      }
      if (url.includes('/dashboard/queues/only-on-a')) {
        return Promise.resolve(
          Response.json({
            ok: true,
            name: 'only-on-a',
            paused: false,
            counts: {
              waiting: 1,
              prioritized: 0,
              active: 0,
              completed: 0,
              failed: 0,
              delayed: 0,
              'waiting-children': 0,
              paused: 0,
            },
          })
        );
      }
      if (url.includes('/stall-config'))
        return Promise.resolve(
          Response.json({
            ok: true,
            config: { enabled: true, stallInterval: 30000, maxStalls: 2, gracePeriod: 5000 },
          })
        );
      if (url.includes('/dlq-config'))
        return Promise.resolve(
          Response.json({
            ok: true,
            config: {
              autoRetry: false,
              autoRetryInterval: 60000,
              maxAutoRetries: 3,
              maxAge: 86400000,
              maxEntries: 1000,
            },
          })
        );
      return Promise.resolve(
        Response.json({
          ok: true,
          limits: { rateLimit: null, concurrency: null, rateLimitTtl: -2, maxed: false },
        })
      );
    }) as typeof fetch;

    const host = mount(createElement(MemoryRouter, null, createElement(QueueControl)));
    await settle(20);
    expect(host.textContent).toContain('only-on-a');

    blockB = true;
    act(() => useConnectionStore.setState({ baseUrl: 'http://srv-b.test' }));
    await settle(20);
    expect(host.textContent).toContain('Discovering queues');
  });

  test('DlqControl export survives invalid enteredAt timestamp and FilterBar falls back when column disappears', async () => {
    const html = renderToStaticMarkup(
      createElement(FilterBar, {
        columns: ['id', 'state'],
        filter: { column: 'removed_col', op: 'eq', value: 'x' },
        onChange: () => {},
      })
    );
    expect(html).toContain('selected=""');
    expect(html).toContain('>id<');

    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dashboard/queues?')) {
        return Promise.resolve(
          Response.json({
            ok: true,
            total: 1,
            limit: 500,
            offset: 0,
            timestamp: 1,
            queues: [{ name: 'q1', paused: false, waiting: 0, delayed: 0, active: 0, dlq: 1 }],
          })
        );
      }
      if (url.includes('/dlq/stats')) {
        return Promise.resolve(
          Response.json({
            ok: true,
            stats: { total: 1, byReason: { failed: 1 }, pendingRetry: 0, expired: 0 },
          })
        );
      }
      return Promise.resolve(
        Response.json({
          ok: true,
          total: 1,
          entries: [
            {
              job: { id: 'j-bad-ts', name: 'x', queue: 'q1', data: {} },
              reason: 'failed',
              error: 'boom',
              enteredAt: 9e16,
            },
          ],
        })
      );
    }) as typeof fetch;
    const host = mount(createElement(MemoryRouter, null, createElement(DlqControl)));
    await settle(25);
    const exportBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Export')
    );
    expect(exportBtn).toBeDefined();
    expect(() => act(() => exportBtn!.click())).not.toThrow();
  });

  test('QueryRunner JSON export preserves duplicate SQL column names instead of overwriting', async () => {
    let downloaded = '';
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = ((blob: Blob) => {
      void blob.text().then((t) => {
        downloaded = t;
      });
      return 'blob:test';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => {};
    globalThis.fetch = (() =>
      Promise.resolve(
        Response.json({
          ok: true,
          columns: ['id', 'id'],
          rows: [[1, 2]],
          rowCount: 1,
          truncated: false,
          ms: 1,
        })
      )) as typeof fetch;
    try {
      const host = mount(
        createElement(QueryRunner, {
          sql: 'SELECT 1 AS id, 2 AS id',
          setSql: () => {},
          editorRef: { current: null },
        })
      );
      const runBtn = [...host.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Run'
      );
      act(() => runBtn?.click());
      await settle(15);
      const jsonBtn = [...host.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'JSON'
      );
      act(() => jsonBtn?.click());
      await settle(15);
      const parsed = JSON.parse(downloaded) as Array<Record<string, unknown>>;
      expect(Object.keys(parsed[0] ?? {})).toHaveLength(2);
      expect(Object.values(parsed[0] ?? {})).toEqual([1, 2]);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });
});
