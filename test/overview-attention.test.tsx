import { afterEach, describe, expect, test } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useAlertRuntimeStore } from '../src/components/dashboard/stores/alertRuntimeStore';
import type { QueueSummaryFull } from '../src/lib/bqTypes';
import type { OverviewResponse } from '../src/lib/types';
import { findAttention } from '../src/pages/control/overview/attention';
import { OverviewStatus } from '../src/pages/control/overview/OverviewStatus';
import { ensureDom } from './domSetup';

ensureDom();

type Counts = Partial<QueueSummaryFull['counts']>;
const queue = (name: string, counts: Counts = {}, paused = false) =>
  ({
    name,
    paused,
    counts: {
      waiting: 0,
      prioritized: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0,
      ...counts,
    },
  }) as QueueSummaryFull;

const worker = (queue: string, lastSeen = 1_000) => ({
  id: queue,
  name: 'w',
  queues: [queue],
  lastSeen,
});

function overview(over: { dlq?: number; workers?: unknown; storage?: unknown; cluster?: unknown }) {
  const workers = { list: [], truncated: false, ...(over.workers as object) } as {
    list?: unknown[];
  };
  const total = workers.list?.length ?? 0;
  return {
    stats: { dlq: over.dlq ?? 0 },
    workers: { total, active: total, ...workers },
    storage: over.storage ?? { diskFull: false, error: null },
    cluster: over.cluster,
  } as unknown as OverviewResponse;
}

const texts = (o: OverviewResponse, queues: QueueSummaryFull[]) =>
  findAttention(o, queues).map((item) => [item.text, item.to]);

describe('what needs attention on the Overview', () => {
  test('nothing, when jobs flow', () => {
    const busy = overview({ workers: { list: [worker('emails')] } });
    expect(texts(busy, [queue('emails', { waiting: 900, active: 4 })])).toEqual([]);
    expect(texts(overview({}), [])).toEqual([]);
  });

  test('failed jobs, naming the queue when there is only one', () => {
    expect(texts(overview({ dlq: 1 }), [queue('emails', { failed: 1 }), queue('b')])).toEqual([
      ['1 failed job in emails', '/dlq?queue=emails'],
    ]);
    expect(
      texts(overview({ dlq: 5 }), [queue('a b', { failed: 2 }), queue('c', { failed: 3 })])
    ).toEqual([['5 failed jobs in 2 queues', '/dlq']]);
  });

  test('jobs that wait in a queue no worker is connected to', () => {
    const o = overview({ workers: { list: [worker('emails')] } });
    expect(
      texts(o, [queue('emails', { waiting: 5 }), queue('re/ports', { waiting: 2, prioritized: 1 })])
    ).toEqual([
      ['3 jobs are waiting in re/ports and no worker is connected', '/queues/re%2Fports'],
    ]);
    expect(texts(o, [queue('a', { waiting: 1 }), queue('b', { waiting: 1 })])).toEqual([
      ['2 jobs are waiting in 2 queues with no worker connected', '/workers'],
    ]);
  });

  test('a worker that stopped answering does not count as connected', () => {
    // The server keeps it listed for a while and only lowers the active count.
    const list = [worker('reports', 100), worker('emails', 900)];
    const waiting = [queue('emails', { waiting: 1 }), queue('reports', { waiting: 1 })];
    expect(texts(overview({ workers: { list, active: 2 } }), waiting)).toEqual([]);
    expect(texts(overview({ workers: { list, active: 1 } }), waiting)).toEqual([
      ['1 job is waiting in reports and no worker is connected', '/queues/reports'],
    ]);
    expect(texts(overview({ workers: { list, active: 0 } }), waiting)).toEqual([
      ['2 jobs are waiting in 2 queues with no worker connected', '/workers'],
    ]);
  });

  test('says nothing about workers when it cannot know', () => {
    const waiting = [queue('emails', { waiting: 5 })];
    // Something is processing the queue, for example over plain HTTP.
    expect(texts(overview({}), [queue('emails', { waiting: 5, active: 1 })])).toEqual([]);
    // The list is cut, or belongs to one broker of several.
    expect(texts(overview({ workers: { truncated: true } }), waiting)).toEqual([]);
    const cluster = { mode: 'postgres', brokerId: 'b1', nodes: [{ status: 'online' }] };
    expect(texts(overview({ cluster }), waiting)).toEqual([]);
    expect(texts(overview({ workers: { list: undefined } }), waiting)).toEqual([]);
  });

  test('a paused queue that holds jobs, instead of a missing worker', () => {
    expect(texts(overview({}), [queue('emails', { waiting: 2 }, true)])).toEqual([
      ['emails is paused with 2 jobs waiting', '/queues/emails'],
    ]);
    expect(texts(overview({}), [queue('emails', {}, true)])).toEqual([]);
  });

  test('a full disk comes first, then servers that stopped answering', () => {
    const o = overview({
      dlq: 1,
      storage: { diskFull: true },
      cluster: {
        mode: 'postgres',
        brokerId: 'b1',
        nodes: [{ status: 'online' }, { status: 'stale' }],
      },
    });
    const items = findAttention(o, [queue('a', { failed: 1 })]);
    expect(items.map((item) => item.text)).toEqual([
      'The disk is full: new jobs cannot be saved',
      '1 of 2 servers stopped answering',
      '1 failed job in a',
    ]);
    expect(items.map((item) => item.critical === true)).toEqual([true, true, false]);
  });
});

describe('status at the top of the Overview', () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    act(() => useAlertRuntimeStore.setState({ breaching: [] }));
  });

  function show(items: ReturnType<typeof findAttention>) {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <MemoryRouter>
          <OverviewStatus items={items} summary="2 queues, 1 worker" />
        </MemoryRouter>
      )
    );
    cleanups.push(() => {
      act(() => root.unmount());
      host.remove();
    });
    return host;
  }

  test('one plain sentence when all is well', () => {
    const host = show([]);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Everything is working');
    expect(host.textContent).toContain('2 queues, 1 worker');
    expect(host.querySelectorAll('a')).toHaveLength(0);
  });

  test('counts the problems and links each one to its page', () => {
    const items = findAttention(overview({ dlq: 2 }), [queue('emails', { failed: 2 })]);
    const host = show(items);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('1 thing needs attention');
    const link = host.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/dlq?queue=emails');
    expect(link.textContent).toContain('2 failed jobs in emails');

    act(() => useAlertRuntimeStore.setState({ breaching: [{} as never] }));
    expect(host.querySelector('[role="status"]')?.textContent).toBe('2 things need attention');
    expect(host.textContent).toContain('1 of your alerts is firing');
  });
});
