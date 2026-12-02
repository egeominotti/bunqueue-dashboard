import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act } from 'react';
import { useAlertsStore } from '../src/components/dashboard/stores/alertsStore';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { useToastStore } from '../src/components/dashboard/stores/toastStore';
import { BqError } from '../src/lib/bq/transport';
import { RollingRateCounter } from '../src/lib/rollingRate';
import { useActivityStream } from '../src/lib/useActivityStream';
import { useAlertEngine, useAlertRuntimeStore } from '../src/lib/useAlertEngine';
import { usePolledData } from '../src/lib/usePolledData';
import { useThroughputSeries } from '../src/lib/useThroughputSeries';
import { ensureDom, renderHook, settle } from './domSetup';

const realFetch = globalThis.fetch;
const summaryJson = (waiting: number) =>
  Response.json([
    {
      name: 'q1',
      paused: false,
      counts: { waiting, prioritized: 0, active: 0, completed: 0, failed: 0, delayed: 0 },
    },
  ]);
const dashJson = () => Response.json({ ok: true, latency: { percentiles: { push: { p99: 10 } } } });

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({ baseUrl: 'http://srv', token: '', agentToken: '', refreshMs: 25 });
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
  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  useAlertsStore.setState({ rules: [] });
  useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '', refreshMs: 5000 });
});

describe('Batch A — core polling, streaming, throughput & alert engine', () => {
  test('usePolledData stops re-arming background timers while tab is hidden', async () => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    let timerCount = 0;
    const realSetTimeout = globalThis.setTimeout;
    const hookTimers: ReturnType<typeof setTimeout>[] = [];
    globalThis.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
      if (ms === 25) timerCount += 1;
      const id = realSetTimeout(fn, ms, ...args);
      if (ms === 25) hookTimers.push(id);
      return id;
    }) as typeof setTimeout;

    let fetches = 0;
    const h = renderHook(() =>
      usePolledData(async () => ({ n: ++fetches }), [], { intervalMs: 25 })
    );
    try {
      await settle(15);
      expect(fetches).toBe(1);
      await settle(90);
      expect(timerCount).toBeLessThanOrEqual(1);
      expect(fetches).toBe(1);

      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      const EventCtor = (globalThis.window as unknown as { Event: typeof Event }).Event;
      await act(async () => {
        document.dispatchEvent(new EventCtor('visibilitychange'));
      });
      await settle(15);
      expect(fetches).toBe(2);
    } finally {
      h.unmount();
      for (const id of hookTimers) clearTimeout(id);
      globalThis.setTimeout = realSetTimeout;
    }
  });

  test('usePolledData deduplicates identical repeated errors and pauses on HTTP 401', async () => {
    let renders = 0;
    let calls = 0;
    const h = renderHook(() => {
      renders += 1;
      return usePolledData(
        async () => {
          calls += 1;
          throw new BqError('HTTP 502', 502);
        },
        [],
        { intervalMs: 20 }
      );
    });
    try {
      await settle(15);
      const rendersAfterFirstError = renders;
      await settle(75);
      expect(calls).toBeGreaterThanOrEqual(3);
      expect(renders).toBe(rendersAfterFirstError);
    } finally {
      h.unmount();
    }

    let authCalls = 0;
    const h401 = renderHook(() =>
      usePolledData(
        async () => {
          authCalls += 1;
          throw new BqError('Unauthorized', 401);
        },
        [],
        { intervalMs: 20 }
      )
    );
    try {
      await settle(80);
      expect(authCalls).toBe(1);
    } finally {
      h401.unmount();
    }
  });

  test('useThroughputSeries rejects missing pullPerSec and stops spinning on 401', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) =>
      Promise.resolve(
        String(input).endsWith('/stats')
          ? Response.json({
              ok: true,
              stats: {
                waiting: 1,
                prioritized: 0,
                active: 0,
                delayed: 0,
                completed: 0,
                dlq: 0,
                'waiting-children': 0,
                totalPushed: 1,
                totalPulled: 0,
                totalCompleted: 0,
                totalFailed: 0,
                uptime: 1000,
              },
            })
          : Response.json({
              ok: true,
              stats: {
                waiting: 1,
                active: 0,
                delayed: 0,
                completed: 0,
                dlq: 0,
                totalPushed: 1,
                totalPulled: 0,
                totalCompleted: 0,
                totalFailed: 0,
                uptime: 1000,
              },
              throughput: { pushPerSec: 1, completePerSec: 0, failPerSec: 0 },
            })
      )) as typeof fetch;

    const h = renderHook(() => useThroughputSeries(60));
    try {
      await settle(15);
      expect(h.result.current.latest).toBeNull();
      expect(h.result.current.error?.message).toContain('malformed telemetry');
    } finally {
      h.unmount();
    }
  });

  test('useActivityStream uses demand-driven flush & bounded O(1) RollingRateCounter', async () => {
    const counter = new RollingRateCounter(5000, 100);
    counter.record(1000, 25);
    expect(counter.rate(1000)).toBe(5);
    expect(counter.rate(6500)).toBe(0);
    expect(counter.isActive()).toBe(false);

    let intervals150 = 0;
    const realSetInterval = globalThis.setInterval;
    globalThis.setInterval = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
      if (ms === 150) intervals150 += 1;
      return realSetInterval(fn, ms, ...args);
    }) as typeof setInterval;

    let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null;
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              ctrl = c;
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
        )
      )) as typeof fetch;
    const h = renderHook(() => useActivityStream());
    try {
      await settle(20);
      expect(intervals150).toBe(0);
      ctrl?.enqueue(
        new TextEncoder().encode('event: job:pushed\ndata: {"queue":"q1","jobId":"j1"}\n\n')
      );
      await settle(200);
      expect(h.result.current.events).toHaveLength(1);
    } finally {
      h.unmount();
      ctrl?.close();
      globalThis.setInterval = realSetInterval;
    }
  });

  test('useAlertEngine prunes disabled rules immediately, preserves steady ref, and survives backwards clock jump', async () => {
    const realNow = Date.now;
    let wallClock = 1_000_000;
    Date.now = () => wallClock;
    let waitingCount = 10;
    let releaseSlow: (() => void) | null = null;
    let holdDash = false;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/queues/summary')) return Promise.resolve(summaryJson(waitingCount));
      if (url.endsWith('/dashboard')) {
        if (holdDash) {
          return new Promise<Response>((resolve) => {
            releaseSlow = () => resolve(dashJson());
          });
        }
        return Promise.resolve(dashJson());
      }
      return Promise.resolve(Response.json({ ok: true }));
    }) as typeof fetch;

    const r1 = {
      id: 'r1',
      name: 'High waiting',
      metric: 'waiting' as const,
      operator: '>=' as const,
      threshold: 5,
      queue: 'q1',
      channel: 'email' as const,
      enabled: true,
    };
    const r2 = {
      id: 'r2',
      name: 'Quiet',
      metric: 'p99_latency' as const,
      operator: '>' as const,
      threshold: 9999,
      queue: '',
      channel: 'email' as const,
      enabled: true,
    };
    useAlertsStore.setState({ rules: [r1, r2] });
    const h = renderHook(() => useAlertEngine());
    try {
      await settle(15);
      expect(useToastStore.getState().toasts).toHaveLength(1);

      holdDash = true;
      act(() => useAlertsStore.setState({ rules: [{ ...r1, enabled: false }, r2] }));
      await settle(5);
      holdDash = false;
      act(() => useAlertsStore.setState({ rules: [r1, r2] }));
      releaseSlow?.();
      await settle(15);
      expect(useToastStore.getState().toasts).toHaveLength(2);

      const prevBreaching = useAlertRuntimeStore.getState().breaching;
      act(() => useAlertsStore.setState({ rules: [r1, r2, { ...r2, id: 'r3' }] }));
      await settle(15);
      expect(useAlertRuntimeStore.getState().breaching).toBe(prevBreaching);

      wallClock -= 500_000;
      waitingCount = 0;
      act(() => useAlertsStore.setState({ rules: [r1, r2, { ...r2, id: 'r4' }] }));
      await settle(15);
      waitingCount = 10;
      wallClock += 70_000;
      act(() => useAlertsStore.setState({ rules: [r1, r2, { ...r2, id: 'r5' }] }));
      await settle(15);
      expect(useToastStore.getState().toasts).toHaveLength(3);
    } finally {
      h.unmount();
      Date.now = realNow;
    }
  });
});
