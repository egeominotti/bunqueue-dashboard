import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { OverviewResponse, QueueSummaryFull } from '../src/lib/bqTypes';
import { projectOverviewSnapshot } from '../src/pages/control/overview/model';
import { OverviewQueueTable } from '../src/pages/control/overview/OverviewQueueTable';
import { ensureDom } from './domSetup';

const queue = (name: string, counts: Partial<QueueSummaryFull['counts']>): QueueSummaryFull => ({
  name,
  paused: false,
  counts: { waiting: 0, prioritized: 0, active: 0, completed: 0, failed: 0, delayed: 0, ...counts },
});

const overview = {
  ok: true,
  stats: {
    waiting: 0,
    active: 0,
    delayed: 0,
    completed: 0,
    dlq: 0,
    totalPushed: 0,
    totalPulled: 0,
    totalCompleted: 0,
    totalFailed: 0,
    uptime: 1_000,
  },
  throughput: { pushPerSec: 0, pullPerSec: 0, completePerSec: 0, failPerSec: 0 },
  latency: { averages: {}, percentiles: {} },
  memory: { heapUsed: 1, heapTotal: 2, rss: 3 },
  collections: {},
  workers: { total: 0, active: 0, list: [], truncated: false },
  crons: { total: 0, list: [], truncated: false },
  storage: {},
  timestamp: Date.now(),
} as unknown as OverviewResponse;

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

describe('overview queue ranking', () => {
  test('keeps queues with in-flight work ahead of idle ones', () => {
    const summary = [
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((n) => queue(`idle-${n}`, { completed: 1 })),
      queue('orders', { active: 5 }),
      queue('broken', { failed: 2 }),
    ];
    const names = projectOverviewSnapshot(overview, summary).details.map((q) => q.name);
    expect(names.slice(0, 2)).toEqual(['broken', 'orders']);
    expect(names).toHaveLength(6);
  });

  test('tells the operator when only the busiest subset is shown', () => {
    ensureDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    cleanups.push(() => {
      act(() => root.unmount());
      host.remove();
    });
    const details = [queue('orders', { active: 1 })];
    act(() =>
      root.render(
        createElement(MemoryRouter, null, createElement(OverviewQueueTable, { details, total: 9 }))
      )
    );
    expect(host.textContent).toContain('busiest 1 of 9');
    expect(host.textContent).toContain('View all 9');
  });
});
