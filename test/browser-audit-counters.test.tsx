import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { UsagePro } from '../src/pages/control/UsagePro';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const overview = (stats: Record<string, number>) => ({
  ok: true,
  stats: {
    waiting: 18,
    active: 0,
    delayed: 0,
    completed: 12,
    dlq: 4,
    totalPushed: 668_419,
    totalPulled: 397_220,
    uptime: 1_859_015,
    ...stats,
  },
  throughput: { pushPerSec: 0, pullPerSec: 0, completePerSec: 0, failPerSec: 0 },
  latency: { averages: {}, percentiles: {} },
  memory: { heapUsed: 37, heapTotal: 14, rss: 55 },
  collections: {},
  workers: { total: 0, active: 0, list: [], truncated: false },
  crons: { total: 3, list: [], truncated: false },
  storage: {},
  timestamp: 1,
});

const summary = [
  {
    name: 'orders',
    paused: false,
    counts: { waiting: 1, prioritized: 5, active: 0, completed: 12, failed: 4, delayed: 0 },
  },
];

async function renderUsage(stats: Record<string, number>) {
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/storage')) {
      return Promise.resolve(Response.json({ ok: true, data: { diskFull: false } }));
    }
    if (url.endsWith('/queues/summary')) return Promise.resolve(Response.json(summary));
    return Promise.resolve(Response.json(overview(stats)));
  }) as typeof fetch;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(createElement(MemoryRouter, {}, createElement(UsagePro))));
  await settle(15);
  const text = (host.textContent ?? '').replace(/\s+/g, ' ');
  act(() => root.unmount());
  host.remove();
  return text;
}

describe('usage counters', () => {
  test('the error rate uses jobs processed since restart, not retained rows', async () => {
    // 12 retained completions and 4 retained failures would read as a 25% error
    // rate although 397,215 jobs completed and none failed since the start.
    const text = await renderUsage({ totalCompleted: 397_215, totalFailed: 0 });
    expect(text).toContain('Error Rate0.00%');
    expect(text).not.toContain('25.00%');
    expect(text).toContain('Jobs completed (since restart)397.215');
    expect(text).toContain('Jobs failed (since restart)0');
    expect(text).toContain('Completed12retained jobs');
    expect(text).toContain('Failed4retained jobs');
  });

  test('a server without session outcome counters shows unknown instead of zero', async () => {
    const text = await renderUsage({});
    expect(text).toContain('Error Rate—');
    expect(text).toContain('Jobs completed (since restart)—');
  });
});
