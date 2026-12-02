import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, Profiler, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { MetricHistory } from '../src/features/metric-history/MetricHistory';
import { metricWindow } from '../src/features/metric-history/model';
import { MonitoringSetup } from '../src/features/monitoring/MonitoringSetup';
import { OverviewPro } from '../src/pages/control/OverviewPro';
import { UsagePro } from '../src/pages/control/UsagePro';
import { ensureDom, settle } from './domSetup';

const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

function mountHost(renderElement: (host: HTMLElement) => ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(renderElement(host)));
  return { host, unmount };
}

const overviewPayload = (uptime: number, timestamp: number) => ({
  ok: true,
  timestamp,
  stats: {
    waiting: 2,
    active: 1,
    delayed: 0,
    completed: 10,
    dlq: 0,
    totalPushed: 20,
    totalPulled: 12,
    totalCompleted: 10,
    totalFailed: 0,
    uptime,
  },
  throughput: { pushPerSec: 1.5, pullPerSec: 1.0, completePerSec: 1.0, failPerSec: 0 },
  memory: { heapUsed: 16, heapTotal: 32, rss: 48 },
  crons: { total: 1, list: [{ name: `volatile-${timestamp}` }] },
  workers: { total: 1, active: 1, list: [{ id: `w-${timestamp}` }] },
  collections: { noise: timestamp },
  latency: { averages: { pushMs: timestamp % 10 }, percentiles: {} },
});

const summaryPayload = [
  {
    name: 'orders',
    paused: false,
    counts: { waiting: 3, prioritized: 5, active: 1, completed: 10, failed: 0, delayed: 0 },
  },
];

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({
    baseUrl: 'http://server.test',
    agentBaseUrl: 'http://agent.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    baseUrl: '/api',
    agentBaseUrl: 'http://localhost:6800',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Batch D — OverviewPro & UsagePro correctness & render stability', () => {
  test('UsagePro forwards lifecycle abort signal on unmount', async () => {
    const signals: Array<AbortSignal | null | undefined> = [];
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init?.signal);
      return new Promise<Response>(() => {});
    }) as typeof fetch;

    const { unmount } = mountHost(() => createElement(UsagePro));
    await settle(5);
    expect(signals).toHaveLength(3);
    expect(signals.every((s) => s?.aborted === false)).toBe(true);
    unmount();
    expect(signals.every((s) => s?.aborted === true)).toBe(true);
  });

  test('UsagePro displays Ready backlog (waiting+prioritized) and skips idle re-renders', async () => {
    useConnectionStore.setState({ refreshMs: 15 });
    let poll = 0;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/dashboard')) {
        poll += 1;
        return Promise.resolve(Response.json(overviewPayload(61_000 + poll * 1000, 1000 + poll)));
      }
      if (url.endsWith('/storage')) {
        return Promise.resolve(Response.json({ ok: true, data: { diskFull: false } }));
      }
      if (url.endsWith('/queues/summary')) {
        return Promise.resolve(Response.json(summaryPayload));
      }
      return Promise.resolve(Response.json({ ok: false }, { status: 500 }));
    }) as typeof fetch;

    let renders = 0;
    const { host, unmount } = mountHost(() =>
      createElement(
        Profiler,
        {
          id: 'usage',
          onRender: () => {
            renders += 1;
          },
        },
        createElement(UsagePro)
      )
    );
    await settle(15);
    expect(host.textContent).toContain('Ready backlog');
    expect(host.textContent).toContain('waiting + prioritized');
    expect(host.textContent).toContain('8');
    const rendersAfterFirst = renders;
    const pollsBefore = poll;
    await settle(55);
    expect(poll).toBeGreaterThan(pollsBefore);
    expect(renders).toBe(rendersAfterFirst);
    unmount();
  });

  test('OverviewPro skips idle re-renders and never flashes "last updated never" on degradation', async () => {
    useConnectionStore.setState({ refreshMs: 15 });
    let poll = 0;
    let failNow = false;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/events')) {
        return Promise.resolve(Response.json({ error: 'no sse' }, { status: 404 }));
      }
      if (failNow) return Promise.resolve(Response.json({ error: 'down' }, { status: 503 }));
      if (url.endsWith('/dashboard')) {
        poll += 1;
        return Promise.resolve(Response.json(overviewPayload(61_000 + poll * 1000, 2000 + poll)));
      }
      if (url.endsWith('/queues/summary')) return Promise.resolve(Response.json(summaryPayload));
      return Promise.resolve(Response.json({ ok: false }, { status: 500 }));
    }) as typeof fetch;

    let renders = 0;
    const sawNever: boolean[] = [];
    const { host, unmount } = mountHost((container) =>
      createElement(
        MemoryRouter,
        null,
        createElement(
          Profiler,
          {
            id: 'overview',
            onRender: () => {
              renders += 1;
              if (container.textContent?.includes('last updated never')) sawNever.push(true);
            },
          },
          createElement(OverviewPro)
        )
      )
    );
    await settle(15);
    expect(host.textContent).toContain('bunqueue server connected');
    const rendersAfterFirst = renders;
    const pollsBefore = poll;
    await settle(55);
    expect(poll).toBeGreaterThan(pollsBefore);
    expect(renders).toBe(rendersAfterFirst);

    failNow = true;
    await settle(40);
    expect(host.textContent).toContain('Connection lost');
    expect(host.textContent).toContain('last updated');
    expect(host.textContent).not.toContain('last updated never');
    expect(sawNever).toEqual([]);
    unmount();
  });
});

function changeInput(el: HTMLInputElement, value: string) {
  const key = Object.keys(el).find((name) => name.startsWith('__reactProps$'))!;
  const props = (el as unknown as Record<string, { onChange: (e: unknown) => void }>)[key];
  act(() => props.onChange({ target: { value } }));
}

describe('Batch D — MetricHistory clock skew, SVG downsampling & MonitoringSetup a11y', () => {
  test('metricWindow tolerates up to 2 minutes of server-ahead clock skew without dropping newest bucket', () => {
    const now = Date.UTC(2026, 9, 26, 12, 0, 10);
    const skewed = metricWindow(
      {
        completed: { meta: { count: 7, prevTS: now + 90_000, prevCount: 7 }, data: [7], count: 1 },
        errors: {},
      },
      '1h',
      now
    );
    expect(skewed.series.completed).toMatchObject({
      status: 'available',
      total: 7,
      knownMinutes: 1,
    });

    const farFuture = metricWindow(
      {
        completed: {
          meta: { count: 7, prevTS: now + 3_600_000, prevCount: 7 },
          data: [7],
          count: 1,
        },
        errors: {},
      },
      '1h',
      now
    );
    expect(farFuture.series.completed.status).toBe('outside-window');
  });

  test('MetricHistory downsamples 7d SVG paths preserving spikes, uses non-scaling-stroke, and wires alert a11y', async () => {
    const anchor = Math.floor(Date.now() / 60_000) * 60_000;
    const sevenDays = Array.from({ length: 10_080 }, (_, idx) => (idx === 5000 ? 500 : idx % 2));
    globalThis.fetch = (async () =>
      Response.json({
        ok: true,
        metrics: {
          meta: { count: 10_080, prevTS: anchor, prevCount: 1 },
          data: sevenDays,
          count: 10_080,
        },
      })) as typeof fetch;

    const { host, unmount } = mountHost(() =>
      createElement(MetricHistory, { initialQueue: 'orders' })
    );
    await settle(10);
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === '7d')!.click());
    await settle(15);
    const path = host.querySelector('path[data-metric="completed"]')!;
    const d = path.getAttribute('d') ?? '';
    expect(path.getAttribute('vector-effect')).toBe('non-scaling-stroke');
    expect(d.length).toBeGreaterThan(0);
    expect(d.length).toBeLessThan(30_000);
    expect(d).toContain(',5.00h');
    const input = host.querySelector<HTMLInputElement>('input[name="metric-history-queue"]')!;
    changeInput(input, '../bad');
    const alert = host.querySelector('[role="alert"]')!;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(alert.id);
    unmount();
  });

  test('MonitoringSetup wires aria-invalid/aria-describedby and distinct CopyButton labels', () => {
    const prevHref = window.location.href;
    window.location.href = 'https://dashboard.test/';
    try {
      const { host, unmount } = mountHost(() =>
        createElement(MemoryRouter, null, createElement(MonitoringSetup))
      );
      const copyLabels = [...host.querySelectorAll('button[aria-label^="Copy"]')]
        .map((b) => b.getAttribute('aria-label'))
        .filter(Boolean);
      expect(copyLabels).toHaveLength(2);
      expect(new Set(copyLabels).size).toBe(2);
      const urlInput = host.querySelector<HTMLInputElement>('input[name="scrape-url"]')!;
      changeInput(urlInput, 'https://user:pw@queue.test/prometheus');
      const urlAlert = host.querySelector('[role="alert"]')!;
      expect(urlInput.getAttribute('aria-invalid')).toBe('true');
      expect(urlInput.getAttribute('aria-describedby')).toBe(urlAlert.id);
      changeInput(urlInput, 'https://queue.test/prometheus');
      const jobInput = host.querySelector<HTMLInputElement>('input[name="scrape-job-name"]')!;
      changeInput(jobInput, 'bad\njob');
      const jobAlert = host.querySelector('[role="alert"]')!;
      expect(jobInput.getAttribute('aria-invalid')).toBe('true');
      expect(jobInput.getAttribute('aria-describedby')).toBe(jobAlert.id);
      expect(urlInput.getAttribute('aria-invalid')).toBeNull();
      unmount();
    } finally {
      window.location.href = prevHref;
    }
  });
});
