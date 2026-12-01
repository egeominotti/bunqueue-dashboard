import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { ServerTargetClient } from '../src/lib/bq';
import { createBenchmarkCompensationQueue } from '../src/pages/control/benchmark/compensationQueue';
import {
  createBenchmarkQueueName,
  DEFAULT_CONFIG,
  isDashboardBenchmarkQueue,
} from '../src/pages/control/benchmark/engine';
import {
  type BenchmarkLoopContext,
  createConsumer,
  createProducer,
} from '../src/pages/control/benchmark/runLoops';
import { freshBenchmarkStats } from '../src/pages/control/benchmark/runtimeState';
import { EndpointDiagnostics } from '../src/pages/control/diagnostics/DiagnosticsPanels';
import { ConfigCard } from '../src/pages/control/server/ConfigCard';
import { configDraftError } from '../src/pages/control/server/configEditor';
import { ProcessLogs } from '../src/pages/control/server/ProcessLogs';
import { fetchHealthWithTimeout } from '../src/pages/settings/health';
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

function mount(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(element));
  return Object.assign(host, {
    rerender: (next: ReturnType<typeof createElement>) => act(() => root.render(next)),
  });
}

describe('Batch 5 audit regressions — benchmark, server control, diagnostics & settings', () => {
  test('Benchmark: UUID v4 fallback works without randomUUID, retry preserves ownJobIds, failed push omits pushLat', async () => {
    const desc = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
      configurable: true,
      value: undefined,
    });
    try {
      const q = createBenchmarkQueueName();
      expect(isDashboardBenchmarkQueue(q)).toBe(true);
    } finally {
      if (desc) Object.defineProperty(globalThis.crypto, 'randomUUID', desc);
      else Reflect.deleteProperty(globalThis.crypto, 'randomUUID');
    }

    let pullNum = 0;
    let hbNum = 0;
    let running = true;
    const stats = freshBenchmarkStats();
    const ownJobIds = new Set(['job-1']);
    const client = {
      addJobsBulk: async () => Promise.reject(new Error('503 busy')),
      pullBatch: async () => {
        pullNum += 1;
        if (pullNum <= 2) return { ok: true, jobs: [{ id: 'job-1' }], tokens: [`tok-${pullNum}`] };
        return { ok: true, jobs: [], tokens: [] };
      },
      heartbeatBatch: async () => {
        hbNum += 1;
        if (hbNum === 1) throw new Error('transient blip');
        return { ok: true, data: { ok: true, count: 1 } };
      },
      ackBatch: async () => ({ ok: true }),
      retryJob: async () => ({ ok: true }),
    } as unknown as ServerTargetClient;

    const ctx: BenchmarkLoopContext = {
      batch: 1,
      blob: '',
      client,
      compensationQueue: createBenchmarkCompensationQueue(),
      deadline: Number.POSITIVE_INFINITY,
      isCurrent: () => true,
      ownJobIds,
      payload: 0,
      pendingPushes: new Set(),
      processMs: 0,
      producersDone: () => true,
      queue: 'benchmark',
      runId: 'r1',
      runConfig: {
        ...DEFAULT_CONFIG,
        total: 1,
        batch: 1,
        producers: 1,
        workers: 1,
        workerBatch: 1,
        processMs: 0,
      },
      shouldContinue: () => running,
      stats,
      stop: () => {
        running = false;
      },
      total: 1,
      workerBatch: 1,
    };

    await createProducer(ctx)();
    expect(stats.pushFailed).toBe(1);
    expect(stats.pushLat).toHaveLength(0);

    await createConsumer(ctx)();
    expect(stats.completed).toBe(1);
    expect(stats.error).not.toContain('foreign');
  });

  test('ServerControl: configDraftError rejects blank command, ConfigCard preserves EnvVarsEditor across identical polls, ProcessLogs handles bad ts', async () => {
    expect(
      configDraftError({
        command: '   ',
        httpPort: 6790,
        tcpPort: 6791,
        dataPath: './d',
        extraEnv: {},
      })
    ).toContain('Command');

    const mkStatus = () => ({
      status: 'running' as const,
      generation: 1,
      configRevision: 2,
      pid: 1,
      startedAt: Date.now(),
      exitCode: null,
      healthy: true,
      version: '2.9.3',
      config: {
        command: 'bunqueue',
        httpPort: 6790,
        tcpPort: 6791,
        dataPath: './d',
        extraEnv: { A: '1' },
      },
      runningConfig: {
        command: 'bunqueue',
        httpPort: 6790,
        tcpPort: 6791,
        dataPath: './d',
        extraEnv: { A: '1' },
      },
      db: { path: './d', exists: true, size: 1, walSize: 0, shmSize: 0, totalSize: 1, mtimeMs: 1 },
    });

    const host = mount(
      createElement(ConfigCard, {
        status: mkStatus(),
        onSaved: () => {},
        running: true,
        transitioning: false,
      })
    );
    await settle(10);
    const firstEnvInput = host.querySelector('input[placeholder="KEY"]');
    expect(firstEnvInput).not.toBeNull();
    host.rerender(
      createElement(ConfigCard, {
        status: mkStatus(),
        onSaved: () => {},
        running: true,
        transitioning: false,
      })
    );
    await settle(10);
    expect(host.querySelector('input[placeholder="KEY"]')).toBe(firstEnvInput);

    let sawSignal = false;
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      sawSignal = init?.signal instanceof AbortSignal;
      return Promise.resolve(
        Response.json({ lines: [{ seq: 1, ts: Number.NaN, stream: 'stdout', line: 'hi' }] })
      );
    }) as typeof fetch;
    const logHost = mount(createElement(ProcessLogs));
    await settle(20);
    const timesBtn = [...logHost.querySelectorAll('button')].find((b) => b.textContent === 'Times');
    act(() => timesBtn?.click());
    expect(logHost.textContent).not.toContain('Invalid Date');
    expect(logHost.textContent).not.toContain('NaN');
    expect(sawSignal).toBe(true);
  });

  test('Diagnostics & Settings: degraded /ready without storage survives; HTML 502 health returns HTTP 502', async () => {
    const html = renderToStaticMarkup(
      createElement(EndpointDiagnostics, {
        snapshot: {
          healthz: 'OK',
          live: 'OK',
          ready: { ok: false, ready: false } as never,
          metrics: null,
          healthzError: null,
          liveError: null,
          readyError: null,
          metricsError: null,
        },
      })
    );
    expect(html).toContain('Not ready');
    expect(html).toContain('Persistence is degraded');

    globalThis.fetch = (() =>
      Promise.resolve(
        new Response('<html>502 Bad Gateway</html>', {
          status: 502,
          headers: { 'content-type': 'text/html' },
        })
      )) as typeof fetch;
    await expect(fetchHealthWithTimeout('http://srv.test/health')).rejects.toThrow('HTTP 502');
  });
});
