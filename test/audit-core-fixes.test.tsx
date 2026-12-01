import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useAlertsStore } from '../src/components/dashboard/stores/alertsStore';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { useToastStore } from '../src/components/dashboard/stores/toastStore';
import { titleFor } from '../src/components/layout/pageTitle';
import { StatusBadge } from '../src/components/ui/StatusBadge';
import { api } from '../src/lib/api';
import { getDbExportAtTarget } from '../src/lib/bq/database';
import { captureAgentRequestTarget } from '../src/lib/bq/transport';
import { nextCronRuns } from '../src/lib/cronPreview';
import { toCsv } from '../src/lib/exportFile';
import { layoutDag } from '../src/lib/flowLayout';
import { formatCompact, formatMs, formatRelativeTime } from '../src/lib/format';
import { streamEvents } from '../src/lib/sse';
import { useActivityStream } from '../src/lib/useActivityStream';
import { useAlertEngine, useAlertRuntimeStore } from '../src/lib/useAlertEngine';
import { usePolledData } from '../src/lib/usePolledData';
import { ensureDom, renderHook, settle } from './domSetup';

const realFetch = globalThis.fetch;

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({ baseUrl: '/api', token: '', refreshMs: 5000 });
  useAlertsStore.setState({ rules: [] });
  useAlertRuntimeStore.setState({
    breaching: [],
    status: 'idle',
    error: null,
    connectionIdentity: null,
  });
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  useAlertsStore.setState({ rules: [] });
  useConnectionStore.setState({ baseUrl: '/api', token: '', refreshMs: 5000 });
});

describe('Batch 2 audit regressions — core lib, hooks, clients & shell', () => {
  test('H1: nextCronRuns rejects prototype keys without crashing or passing validation', () => {
    for (const expr of [
      'constructor',
      '__proto__',
      'toString',
      '* * * constructor *',
      '* * * * __proto__',
    ]) {
      const result = nextCronRuns(expr, 3, Date.UTC(2026, 0, 1));
      expect(result.valid).toBe(false);
      expect(result.runs).toEqual([]);
    }
  });

  test('H2 & L5: useAlertEngine skips unneeded endpoints and preserves fractional breach values', async () => {
    const paths: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      paths.push(url);
      if (url.includes('/queues/summary')) {
        return Promise.resolve(
          Response.json([
            {
              name: 'q1',
              paused: false,
              counts: {
                waiting: 0,
                prioritized: 0,
                active: 0,
                completed: 249,
                failed: 1,
                delayed: 0,
              },
            },
          ])
        );
      }
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          Response.json({ ok: true, latency: { percentiles: { push: { p99: 12.4 } } } })
        );
      }
      return Promise.resolve(Response.json({ ok: false, error: 'unexpected' }, { status: 500 }));
    }) as typeof fetch;

    // 1/250 = 0.4% error rate -> breaches >= 0.2, should NOT fetch /dashboard/queues
    useAlertsStore.setState({
      rules: [
        {
          id: 'err-rate',
          name: 'Low error threshold',
          metric: 'error_rate',
          operator: '>=',
          threshold: 0.2,
          queue: '',
          channel: 'email',
          enabled: true,
        },
      ],
    });
    const hook = renderHook(() => useAlertEngine());
    await settle(20);
    expect(paths.some((p) => p.includes('/dashboard/queues'))).toBe(false);
    expect(useAlertRuntimeStore.getState().status).toBe('live');
    expect(useToastStore.getState().toasts[0]?.detail).toContain('now 0.4');
    hook.unmount();
  });

  test('H3 & M8: api.ts dispatches auth:required on 401 and returns empty string for empty text 200', async () => {
    const events: CustomEvent[] = [];
    const listener = (e: Event) => events.push(e as CustomEvent);
    window.addEventListener('auth:required', listener);
    try {
      globalThis.fetch = (() =>
        Promise.resolve(new Response('Unauthorized', { status: 401 }))) as typeof fetch;
      await expect(api.overview()).rejects.toThrow('HTTP 401');
      expect(events).toHaveLength(1);
      expect(events[0]?.detail).toMatchObject({ scope: 'server', target: '/api' });

      globalThis.fetch = (() => Promise.resolve(new Response('', { status: 200 }))) as typeof fetch;
      expect(await api.healthz()).toBe('');
    } finally {
      window.removeEventListener('auth:required', listener);
    }
  });

  test('H3 & H5: sse.ts dispatches auth:required on 401 and useActivityStream stops retrying on 401/invalid queue', async () => {
    let calls = 0;
    const events: CustomEvent[] = [];
    const listener = (e: Event) => events.push(e as CustomEvent);
    window.addEventListener('auth:required', listener);
    try {
      globalThis.fetch = (() => {
        calls += 1;
        return Promise.resolve(new Response('nope', { status: 401 }));
      }) as typeof fetch;
      await expect(
        streamEvents('/api/events', () => {}, new AbortController().signal)
      ).rejects.toThrow('401');
      expect(events).toHaveLength(1);

      calls = 0;
      const hook = renderHook(() => useActivityStream());
      await settle(40);
      expect(calls).toBe(1);
      expect(hook.result.current.error?.message).toContain('401');
      hook.unmount();

      // Invalid queue name fails once with TypeError, does not spin reconnect loop.
      const invalidHook = renderHook(() => useActivityStream('bad/queue'));
      await settle(30);
      expect(invalidHook.result.current.error).not.toBeNull();
      invalidHook.unmount();
    } finally {
      window.removeEventListener('auth:required', listener);
    }
  });

  test('M1: usePolledData preserves data when refreshMs changes and avoids redundant visibility burst', async () => {
    let fetches = 0;
    const hook = renderHook(() =>
      usePolledData(async () => {
        fetches += 1;
        return { count: fetches };
      }, [])
    );
    await settle(20);
    expect(hook.result.current.data).toEqual({ count: 1 });
    expect(hook.result.current.loading).toBe(false);

    // Changing refreshMs must NOT blank data or flip loading back to true.
    act(() => {
      useConnectionStore.setState({ refreshMs: 10_000 });
    });
    expect(hook.result.current.data).toEqual({ count: 1 });
    expect(hook.result.current.loading).toBe(false);
    await settle(20);
    expect(fetches).toBe(1);

    // Rescheduled loop still honors visibilitychange refresh when idle without blanking data.
    const EventCtor = (globalThis.window as unknown as { Event: typeof Event }).Event;
    await act(async () => {
      document.dispatchEvent(new EventCtor('visibilitychange'));
    });
    await settle(20);
    expect(fetches).toBe(2);
    expect(hook.result.current.data).toEqual({ count: 2 });
    hook.unmount();
  });

  test('M6: getDbExportAtTarget cancels unread body when export header validation fails', async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('fake'));
      },
      cancel() {
        cancelled = true;
      },
    });
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } })
      )) as typeof fetch;

    const target = captureAgentRequestTarget();
    await expect(getDbExportAtTarget(target, { table: 'jobs', dir: 'asc' })).rejects.toThrow(
      'unsupported contract version'
    );
    expect(cancelled).toBe(true);
  });

  test('L4, L6, L8: pageTitle, StatusBadge, toCsv, format, and layoutDag edge cases', () => {
    expect(titleFor('/queues/a/b')).toBe('Page not found');
    expect(titleFor('/queues-classic/a/b')).toBe('Page not found');

    const badgeHtml = renderToStaticMarkup(<StatusBadge status="constructor" />);
    expect(badgeHtml).not.toContain('function Object');
    expect(badgeHtml).toContain('text-zinc-400');

    expect(toCsv([{ a: 1 }], ['a', 'toString'])).toBe('a,toString\n1,');

    expect(formatRelativeTime(1000, Number.NaN)).toBe('—');
    expect(formatCompact(999.6)).toBe('1.0K');
    expect(formatCompact(-1500)).toBe('-1.5K');
    expect(formatMs(-5)).toBe('—');

    expect(layoutDag(['a', 'a', 'b'], [{ from: 'a', to: 'b', kind: 'child' }]).nodes).toHaveLength(
      2
    );
  });
});
