import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { BenchmarkConfiguration } from '../src/pages/control/benchmark/BenchmarkConfiguration';
import {
  BenchmarkQueueCounts,
  BenchmarkSummary,
} from '../src/pages/control/benchmark/BenchmarkResults';
import { createBenchmarkCompensationQueue } from '../src/pages/control/benchmark/compensationQueue';
import { DEFAULT_CONFIG } from '../src/pages/control/benchmark/engine';
import { normalizeRunConfig } from '../src/pages/control/benchmark/prepareRun';
import { RunHistory } from '../src/pages/control/benchmark/RunHistory';
import { freshBenchmarkStats, summarizeRun } from '../src/pages/control/benchmark/runtimeState';
import { useBenchmark } from '../src/pages/control/benchmark/useBenchmark';
import { ensureDom, renderHook, settle } from './domSetup';

ensureDom();

const realFetch = globalThis.fetch;
const mounted = new Set<() => void>();

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'content-type': 'application/json' } });

const benchmarkCounts = (over: Record<string, number> = {}) => ({
  waiting: 0,
  prioritized: 0,
  delayed: 0,
  active: 0,
  paused: 0,
  'waiting-children': 0,
  completed: 0,
  failed: 0,
  ...over,
});

function render(element: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  let active = true;
  const unmount = () => {
    if (!active) return;
    active = false;
    act(() => root.unmount());
    host.remove();
    mounted.delete(unmount);
  };
  mounted.add(unmount);
  act(() => root.render(element));
  return { host, unmount };
}

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({
    activeProfileId: 'profile-a',
    baseUrl: 'http://server-a.test',
    token: 'tok-a',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const unmount of [...mounted]) unmount();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    activeProfileId: 'default',
    baseUrl: '/api',
    token: '',
    refreshMs: 3000,
  });
});

describe('Batch H — Benchmark engine & runtime fixes', () => {
  test('BUG #2: normalizeRunConfig rejects batch * payload exceeding 64 MiB bulk payload limit', () => {
    const result = normalizeRunConfig({ ...DEFAULT_CONFIG, batch: 5000, payload: 65_536 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('64 MiB');

    expect(normalizeRunConfig({ ...DEFAULT_CONFIG, batch: 100, payload: 128 }).ok).toBe(true);
  });

  test('BUG #9: summarizeRun reports bytesPerSec and BenchmarkSummary renders it', () => {
    const stats = freshBenchmarkStats();
    stats.pushed = 10;
    stats.completed = 10;
    stats.bytes = 2048;
    const summary = summarizeRun(stats, 2000);
    expect(summary.bytesPerSec).toBe(1024);
    expect('mbPerSec' in summary).toBe(false);

    const view = render(createElement(BenchmarkSummary, { summary }));
    expect(view.host.textContent).toContain('1.0 KB/s');
  });

  test('BUG #10 & #11: preflight sets runCfg immediately, aborts on stop(), and fast <200ms run populates chart series', async () => {
    let preflightSignal: AbortSignal | undefined;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/dashboard')) {
        preflightSignal = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError'))
          );
        });
      }
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    const hook = renderHook(() => useBenchmark());
    let runPromise!: Promise<void>;
    act(() => {
      runPromise = hook.result.current.run({
        ...DEFAULT_CONFIG,
        total: 10,
        batch: 10,
        producers: 1,
        workers: 0,
      });
    });
    await settle(10);
    expect(hook.result.current.phase).toBe('preflight');
    expect(hook.result.current.runCfg?.total).toBe(10);

    act(() => hook.result.current.stop());
    await act(async () => runPromise);
    expect(preflightSignal?.aborted).toBe(true);
    expect(hook.result.current.phase).toBe('stopped');
    hook.unmount();

    let pulls = 0;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/dashboard')) return Promise.resolve(json({ ok: true }));
      if (url.endsWith('/counts')) {
        return Promise.resolve(json({ ok: true, counts: benchmarkCounts() }));
      }
      if (url.endsWith('/jobs/bulk')) return Promise.resolve(json({ ok: true, ids: ['j-1'] }));
      if (url.endsWith('/pull-batch')) {
        pulls += 1;
        return Promise.resolve(
          json({
            ok: true,
            jobs: pulls === 1 ? [{ id: 'j-1' }] : [],
            tokens: pulls === 1 ? ['t-1'] : [],
          })
        );
      }
      if (url.endsWith('/heartbeat-batch')) {
        return Promise.resolve(json({ ok: true, data: { ok: true, count: 1 } }));
      }
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    const fast = renderHook(() => useBenchmark());
    await act(async () => {
      await fast.result.current.run({
        ...DEFAULT_CONFIG,
        total: 1,
        batch: 1,
        producers: 1,
        workers: 1,
        workerBatch: 1,
        processMs: 0,
      });
    });
    expect(fast.result.current.phase).toBe('done');
    expect(fast.result.current.live.pushSeries.length).toBeGreaterThan(0);
    expect(fast.result.current.live.doneSeries.length).toBeGreaterThan(0);
    fast.unmount();
  });

  test('PERF #4: compensationQueue preserves FIFO with O(1) dequeue and Benchmark subcomponents are memoized', async () => {
    const queue = createBenchmarkCompensationQueue(2);
    const order: number[] = [];
    let running = 0;
    let peak = 0;
    await Promise.all(
      Array.from({ length: 150 }, (_, i) =>
        queue.run(async () => {
          running += 1;
          peak = Math.max(peak, running);
          order.push(i);
          await Promise.resolve();
          running -= 1;
        })
      )
    );
    expect(peak).toBe(2);
    expect(order).toEqual(Array.from({ length: 150 }, (_, i) => i));

    const memoSymbol = Symbol.for('react.memo');
    expect((BenchmarkConfiguration as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoSymbol);
    expect((BenchmarkQueueCounts as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoSymbol);
    expect((BenchmarkSummary as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoSymbol);
    expect((RunHistory as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoSymbol);
  });
});
