import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { createBackupRunnerCoordinator } from '../src/features/backups/application/backupRunnerCoordinator';
import { parseGeneratedEnvironment } from '../src/features/backups/domain/environmentRecord';
import { allowlistedQuery, loadSavedViews } from '../src/features/discovery/savedViews';
import { scanJobs } from '../src/features/discovery/scanner';
import { QueueGroupReadback } from '../src/features/queue-operations/ui/QueueGroupReadback';
import { QueueOperationsPanel } from '../src/features/queue-operations/ui/QueueOperationsPanel';
import { ensureDom, settle } from './domSetup';
import { repositoryOf } from './queue-operations-ui.repository';

const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({
    profiles: [
      { id: 'a', name: 'Node A', baseUrl: 'http://a.test', agentBaseUrl: 'http://a.agent' },
    ],
    activeProfileId: 'a',
    baseUrl: 'http://a.test',
    agentBaseUrl: 'http://a.agent',
    token: '',
    agentToken: '',
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    profiles: [
      { id: 'default', name: 'Local', baseUrl: '/api', agentBaseUrl: 'http://localhost:6800' },
    ],
    activeProfileId: 'default',
    baseUrl: '/api',
    agentBaseUrl: 'http://localhost:6800',
    token: '',
    agentToken: '',
  });
});

function mount(element: ReturnType<typeof createElement>): HTMLElement {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(element));
  return host;
}

describe('Batch 3 audit regressions — discovery, queue operations & backups', () => {
  test('Discovery: scanner stops paginating once unique query.queue is scanned; savedViews deduplicates and allowlists state', async () => {
    let queuePages = 0;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dashboard/queues')) {
        queuePages += 1;
        return Promise.resolve(
          Response.json({
            ok: true,
            total: 200,
            limit: 100,
            offset: (queuePages - 1) * 100,
            timestamp: 1,
            queues: Array.from({ length: 100 }, (_, i) => ({
              name: i === 0 && queuePages === 1 ? 'target-q' : `q-${queuePages}-${i}`,
              paused: false,
              waiting: 0,
              delayed: 0,
              active: 0,
              dlq: 0,
            })),
          })
        );
      }
      return Promise.resolve(Response.json({ ok: true, jobs: [] }));
    }) as typeof fetch;

    const target = {
      id: 'a',
      name: 'Node A',
      baseUrl: 'http://a.test',
      agentBaseUrl: 'http://a.agent',
      token: '',
      agentToken: '',
    };
    const report = await scanJobs([target], { queue: 'target-q' }, new AbortController().signal);
    expect(queuePages).toBe(1);
    expect(report.coverage[0]?.status).toBe('complete');

    const storage = {
      getItem: () =>
        JSON.stringify([
          { name: 'dup', query: { text: 'one' } },
          { name: ' dup ', query: { text: 'two' } },
        ]),
    };
    expect(loadSavedViews(storage)).toHaveLength(1);
    expect(allowlistedQuery({ state: 'not-a-real-state', text: 'ok' })).toEqual({ text: 'ok' });
  });

  test('QueueOperations: preserves last limits snapshot on refresh failure and formats -2/-1 TTLs', async () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(QueueGroupReadback, {
          snapshot: {
            status: 'waiting',
            meta: {},
            jobs: 1,
            active: 0,
            totalGrouped: 1,
            paused: false,
            entries: [],
            priorityCounts: {},
            rateLimit: null,
            rateLimitTtl: -2,
            concurrency: null,
          },
        })
      )
    );
    expect(html).toContain('No active limit');
    expect(html).not.toContain('-2 ms');

    let calls = 0;
    const repo = {
      ...repositoryOf([]),
      limits: async () => {
        calls += 1;
        if (calls === 1)
          return {
            rateLimit: { max: 10, duration: 1000 },
            concurrency: 2,
            rateLimitTtl: -1,
            maxed: false,
          };
        throw new Error('transient error');
      },
    };
    const host = mount(createElement(QueueOperationsPanel, { queue: 'emails', repository: repo }));
    await settle(15);
    expect(host.textContent).toContain('No expiry');
    const refresh = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Refresh limits')
    );
    act(() => refresh?.click());
    await settle(15);
    expect(host.textContent).toContain('Showing the last successful limit snapshot');
    expect(host.textContent).toContain('10 / 1000 ms');
  });

  test('Backups: rejects non-primitive env JSON and aborts queued coordinator waiters', async () => {
    expect(() => parseGeneratedEnvironment('S3_BUCKET={}')).toThrow();
    expect(() => parseGeneratedEnvironment('S3_BUCKET=[]')).toThrow();
    expect(() => parseGeneratedEnvironment('S3_BUCKET=null')).toThrow();

    const coordinator = createBackupRunnerCoordinator();
    let releaseFirst!: () => void;
    const first = coordinator.run(
      () =>
        new Promise<string>((resolve) => {
          releaseFirst = () => resolve('done');
        })
    );
    const abortCtrl = new AbortController();
    const second = coordinator.run(async () => 'never', abortCtrl.signal);
    abortCtrl.abort();
    await expect(second).rejects.toThrow();
    releaseFirst();
    expect(await first).toBe('done');
  });
});
