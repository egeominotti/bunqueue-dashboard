import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { formatNumber } from '../src/lib/format';
import {
  parseClassicCrons,
  parseClassicDlqPage,
  parseClassicJobsOverview,
  parseClassicMetrics,
  parseClassicOverview,
  parseClassicOverviewTotals,
  parseClassicQueuesPage,
  parseClassicUsage,
  parseClassicWorkers,
} from '../src/pages/classicPayloads';
import { Cron } from '../src/pages/Cron';
import { discoverAllQueues } from '../src/pages/Jobs';
import { Metrics } from '../src/pages/Metrics';
import { Overview } from '../src/pages/Overview';
import {
  parseClassicQueueDetail,
  parseClassicRecentJobs,
} from '../src/pages/queue/queueDetailData';
import { Usage } from '../src/pages/Usage';
import { Workers } from '../src/pages/Workers';
import { ensureDom, settle } from './domSetup';
import { classicOverview, classicQueues } from './fixtures/classic-dashboard';

ensureDom();

const realFetch = globalThis.fetch;
const mounted = new Set<() => void>();

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'content-type': 'application/json' } });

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
    token: 'alpha',
    agentToken: '',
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
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Batch H — Classic payload validation, formatting, and volatile stripping', () => {
  test('BUG #10 & #11: empty 204 fails closed, Overview nullable errorRate, Metrics KvList safe, Usage formatNumber', async () => {
    globalThis.fetch = (() => Promise.resolve(new Response(null, { status: 204 }))) as typeof fetch;
    const views = [
      render(createElement(Overview)),
      render(createElement(Metrics)),
      render(createElement(Usage)),
      render(createElement(Workers)),
      render(createElement(Cron)),
    ];
    await settle(20);
    for (const v of views) {
      expect(v.host.textContent).toContain('Something went wrong');
      v.unmount();
    }

    const zeroOv = classicOverview();
    zeroOv.stats.totalCompleted = 0;
    zeroOv.stats.totalFailed = 0;
    zeroOv.workers.active = 1200;
    zeroOv.workers.total = 1500;
    zeroOv.crons.total = 2500;
    (zeroOv.latency.percentiles as Record<string, unknown>).pull = {
      p50: undefined,
      p95: Number.NaN,
      p99: 4.2,
    };
    (zeroOv.latency.averages as Record<string, unknown>).bad = Number.NaN;
    globalThis.fetch = (() => Promise.resolve(json(zeroOv))) as typeof fetch;

    const ovView = render(createElement(Overview));
    const metView = render(createElement(Metrics));
    const useView = render(createElement(Usage));
    await settle(20);

    const errCard = [...ovView.host.querySelectorAll('div')].find(
      (n) => n.textContent === 'Error Rate'
    )?.parentElement;
    expect(errCard?.textContent).toContain('—');
    expect(errCard?.textContent).not.toContain('0.0%');

    expect(metView.host.textContent).not.toContain('undefinedms');
    expect(metView.host.textContent).not.toContain('NaN');
    expect(useView.host.textContent).toContain(
      `${formatNumber(1200)} active / ${formatNumber(1500)}`
    );
    expect(useView.host.textContent).toContain(formatNumber(2500));
  });

  test('PERF #3 & BUG #10: volatile timestamp/uptime stripped and classicPayloads/queueDetailData reject malformed shapes', async () => {
    let tick = 1;
    useConnectionStore.setState({ refreshMs: 15 });
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dashboard/queues')) {
        return Promise.resolve(
          json({
            ok: true,
            queues: [{ name: 'q1', waiting: 0, delayed: 0, active: 0, dlq: 0, paused: false }],
            total: 1,
            limit: 500,
            offset: 0,
            timestamp: 1_700_000_000_000 + tick * 1000,
          })
        );
      }
      const ov = classicOverview();
      ov.timestamp = 1_700_000_000_000 + tick * 1000;
      ov.stats.uptime = 10_000 + tick * 1000;
      tick += 1;
      return Promise.resolve(json(ov));
    }) as typeof fetch;

    let workerRenders = 0;
    function TrackedWorkers() {
      workerRenders += 1;
      return createElement(Workers);
    }
    const view = render(createElement(TrackedWorkers));
    await settle(65);
    expect(tick).toBeGreaterThanOrEqual(3);
    expect(workerRenders).toBe(1);
    view.unmount();

    expect((await discoverAllQueues()).timestamp).toBe(0);

    const validOv = classicOverview();
    expect('timestamp' in parseClassicOverview(validOv)).toBe(false);
    expect('timestamp' in parseClassicMetrics(validOv)).toBe(false);
    expect('uptime' in parseClassicMetrics(validOv).stats).toBe(false);
    expect('timestamp' in parseClassicUsage(validOv)).toBe(false);
    expect('stats' in parseClassicWorkers(validOv)).toBe(false);
    expect(parseClassicOverviewTotals(validOv).stats.dlq).toBe(2);
    expect(parseClassicJobsOverview(validOv).stats.delayed).toBe(4);
    expect(parseClassicQueuesPage(classicQueues(0, 20), 20, 0).queues).toHaveLength(20);
    expect(
      parseClassicDlqPage({
        ok: true,
        entries: [{ job: { id: 'j1' }, enteredAt: 1, reason: 'r', error: null }],
        total: 1,
      }).total
    ).toBe(1);
    expect(parseClassicCrons({ ok: true, crons: [{ name: 'c1' }] }).crons).toHaveLength(1);
    expect(
      'timestamp' in
        parseClassicQueueDetail(
          {
            ok: true,
            name: 'orders',
            paused: false,
            counts: { waiting: 1, active: 0, completed: 0, failed: 0, delayed: 0 },
            priorityCounts: {},
            dlqPreview: [],
            timestamp: 999,
          },
          'orders'
        )
    ).toBe(false);
    expect(parseClassicRecentJobs({ ok: true, jobs: [{ id: 'j1' }] })).toHaveLength(1);

    for (const bad of [null, undefined, {}, { ok: false }, []]) {
      expect(() => parseClassicOverview(bad)).toThrow();
      expect(() => parseClassicMetrics(bad)).toThrow();
      expect(() => parseClassicUsage(bad)).toThrow();
      expect(() => parseClassicWorkers(bad)).toThrow();
      expect(() => parseClassicOverviewTotals(bad)).toThrow();
      expect(() => parseClassicJobsOverview(bad)).toThrow();
      expect(() => parseClassicQueuesPage(bad, 20, 0)).toThrow();
      expect(() => parseClassicDlqPage(bad)).toThrow();
      expect(() => parseClassicCrons(bad)).toThrow();
      expect(() => parseClassicQueueDetail(bad, 'orders')).toThrow();
      expect(() => parseClassicRecentJobs(bad)).toThrow();
    }
    expect(() =>
      parseClassicOverview({ ...validOv, workers: { ...validOv.workers, truncated: 'no' } })
    ).toThrow();
    expect(() =>
      parseClassicWorkers({ ...validOv, workers: { ...validOv.workers, list: [{ id: '' }] } })
    ).toThrow();
    expect(() =>
      parseClassicJobsOverview({
        ok: true,
        stats: { waiting: 0, active: 0, delayed: 'x', totalCompleted: 0, totalFailed: 0 },
      })
    ).toThrow();
    expect(() =>
      parseClassicQueuesPage({ ok: true, queues: [{ name: '' }], total: 1 }, 20, 0)
    ).toThrow();
    expect(() => parseClassicDlqPage({ ok: true, entries: [{ job: {} }], total: 1 })).toThrow();
    expect(() => parseClassicCrons({ ok: true, crons: [{ name: '' }] })).toThrow();
    expect(() =>
      parseClassicQueueDetail(
        { ok: true, name: 'orders', paused: false, counts: { waiting: 'bad' } },
        'orders'
      )
    ).toThrow();
    expect(() => parseClassicRecentJobs({ ok: true, jobs: [{}] })).toThrow();
  });
});
