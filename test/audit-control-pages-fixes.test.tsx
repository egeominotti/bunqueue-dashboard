import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act } from 'react';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { bulkDependencyError } from '../src/pages/control/bulkAdd/validation';
import { everyPreview, MAX_DELAY_MS } from '../src/pages/control/cron/model';
import { previewDelays } from '../src/pages/control/job/JobBackoff';
import { useJobMutations } from '../src/pages/control/jobsPro/useJobMutations';
import { loadAllQueuePages } from '../src/pages/control/queue/queueDiscovery';
import { ensureDom, renderHook } from './domSetup';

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

describe('Batch 4 audit regressions — bulk add, backoff, cron, queue discovery & mutations', () => {
  test('bulkDependencyError handles a 10,000-job dependency chain without stack overflow', () => {
    const chain = Array.from({ length: 10_000 }, (_, i) => ({
      name: 'step',
      data: {},
      jobId: `j-${i}`,
      dependsOn: i > 0 ? [`j-${i - 1}`] : undefined,
    }));
    expect(bulkDependencyError(chain)).toBeNull();
    chain[0]!.dependsOn = ['j-9999'];
    expect(bulkDependencyError(chain)).toContain('dependency cycle detected');
  });

  test('JobBackoff previewDelays returns 0 (not NaN) when base=0 and attempt>=1024; everyPreview enforces MAX_DELAY_MS', () => {
    const rows = previewDelays({
      id: 'j1',
      name: 'x',
      queue: 'q',
      data: {},
      attempts: 1025,
      maxAttempts: 1028,
      backoffConfig: { type: 'exponential', delay: 0 },
    } as never);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.delayMs === 0 && Number.isFinite(r.delayMs))).toBe(true);

    expect(everyPreview(String(MAX_DELAY_MS + 1))).toBeNull();
    expect(everyPreview('9007199254740993')).toBeNull();
  });

  test('loadAllQueuePages pins target across pages and honours AbortSignal', async () => {
    const urls: string[] = [];
    const ctrl = new AbortController();
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      urls.push(url);
      if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (url.includes('offset=0')) {
        // Switch baseUrl mid-pagination; page 2 must still hit srv-a!
        useConnectionStore.setState({ baseUrl: 'http://srv-b.test' });
        return Response.json({
          ok: true,
          total: 501,
          limit: 500,
          offset: 0,
          timestamp: 1,
          queues: Array.from({ length: 500 }, (_, i) => ({
            name: `q-${i}`,
            paused: false,
            waiting: 0,
            delayed: 0,
            active: 0,
            dlq: 0,
          })),
        });
      }
      return Response.json({
        ok: true,
        total: 501,
        limit: 500,
        offset: 500,
        timestamp: 1,
        queues: [{ name: 'q-500', paused: false, waiting: 0, delayed: 0, active: 0, dlq: 0 }],
      });
    }) as typeof fetch;

    const result = await loadAllQueuePages(ctrl.signal);
    expect(result.queues).toHaveLength(501);
    expect(urls.every((u) => u.startsWith('http://srv-a.test/'))).toBe(true);

    const aborted = new AbortController();
    aborted.abort();
    await expect(loadAllQueuePages(aborted.signal)).rejects.toThrow();
  });

  test('useJobMutations runBulk keeps failed jobs selected and only deselects succeeded ones', async () => {
    let selected = new Set(['j1', 'j2']);
    const setSelected = (updater: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      selected = typeof updater === 'function' ? updater(selected) : updater;
    };
    const rows = [
      { id: 'j1', name: 'a', queue: 'q', data: {}, state: 'delayed' },
      { id: 'j2', name: 'b', queue: 'q', data: {}, state: 'delayed' },
    ] as never[];
    const hook = renderHook(() =>
      useJobMutations({
        queue: 'q',
        view: 'delayed',
        rows,
        selected,
        setSelected,
        refetch: () => {},
      })
    );
    cleanups.push(hook.unmount);

    await act(async () => {
      await hook.result.current.runBulk(
        'Promote',
        async (job) => (job.id === 'j1' ? { ok: true } : Promise.reject(new Error('gone'))),
        () => true
      );
    });
    expect([...selected]).toEqual(['j2']);
  });
});
