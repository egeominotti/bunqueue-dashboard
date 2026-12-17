import {
  createElement,
  describe,
  expect,
  installTestHooks,
  json,
  MetricsPro,
  render,
  settle,
  test,
} from './job-queue-pages-fixes.helpers';

installTestHooks();

describe('Metrics totals', () => {
  test('completed, failed and the error rate count jobs processed since restart', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/queues/summary')) {
        // 12 retained completions and 4 retained failures: a 25% "error rate" if misused.
        return Promise.resolve(
          json([
            {
              name: 'orders',
              paused: false,
              counts: {
                waiting: 0,
                prioritized: 0,
                active: 0,
                completed: 12,
                failed: 4,
                delayed: 0,
              },
            },
          ])
        );
      }
      if (url.endsWith('/stats')) {
        return Promise.resolve(
          json({
            ok: true,
            stats: {
              completed: 12,
              failed: 4,
              waiting: 0,
              prioritized: 0,
              active: 0,
              delayed: 0,
              'waiting-children': 0,
            },
          })
        );
      }
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          json({
            ok: true,
            stats: {
              waiting: 0,
              active: 0,
              delayed: 0,
              completed: 12,
              dlq: 4,
              totalPushed: 2_000,
              totalPulled: 2_000,
              totalCompleted: 1_990,
              totalFailed: 10,
              uptime: 60_000,
            },
            throughput: { pushPerSec: 0, pullPerSec: 0, completePerSec: 0, failPerSec: 0 },
            latency: { averages: {}, percentiles: {} },
            memory: { heapUsed: 1, heapTotal: 2, rss: 3 },
            collections: {},
            workers: { total: 0, active: 0, list: [], truncated: false },
            crons: { total: 0, list: [], truncated: false },
            storage: { diskFull: false, error: null, since: null },
            timestamp: 1,
          })
        );
      }
      return Promise.resolve(json({ ok: false, error: 'unexpected request' }, 500));
    }) as typeof fetch;

    const { container, unmount } = render(createElement(MetricsPro));
    await settle(15);
    const text = (container.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('Completed since restart2.0K');
    expect(text).toContain('Failed since restart10');
    expect(text).toContain('0.50%error rate');
    expect(text).not.toContain('25.00%');
    unmount();
  });
});
