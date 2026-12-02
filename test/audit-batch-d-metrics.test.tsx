import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MetricsStatusPanels } from '../src/pages/control/metrics/MetricsStatusPanels';
import { OperationLatency, PerQueueMetrics } from '../src/pages/control/metrics/MetricsTables';
import { ThroughputCharts } from '../src/pages/control/metrics/ThroughputCharts';

describe('Batch D — MetricsPro charts, latency formatting & memoization', () => {
  test('ThroughputCharts derives dynamic xLabels from elapsed sample span instead of hardcoded -60s', () => {
    const baseLatest = {
      ok: true,
      stats: {
        waiting: 1,
        active: 0,
        delayed: 0,
        completed: 5,
        dlq: 0,
        totalPushed: 5,
        totalPulled: 5,
        totalCompleted: 5,
        totalFailed: 0,
        uptime: 120_000,
      },
      throughput: { pushPerSec: Number.NaN, pullPerSec: 1, completePerSec: 1, failPerSec: 0 },
      latency: { averages: {}, percentiles: {} },
      memory: { heapUsed: 1, heapTotal: 2, rss: 3 },
      collections: {},
      workers: { total: 0, active: 0, list: [], truncated: false },
      crons: { total: 0, list: [], truncated: false },
      storage: { diskFull: false, error: null, since: null },
      timestamp: 1,
    };
    const renderCharts = (pts: number[]) =>
      renderToStaticMarkup(
        createElement(ThroughputCharts, {
          series: {
            push: pts,
            complete: pts,
            fail: pts,
            depth: pts,
            latest: baseLatest,
            error: null,
          },
        })
      );
    const shortHtml = renderCharts([1, 2, 3, 4]);
    expect(shortHtml).toContain('-3s');
    expect(shortHtml).not.toContain('-60s');
    expect(shortHtml).not.toContain('NaN/s');

    const fullHtml = renderCharts(Array.from({ length: 61 }, () => 1));
    for (const tick of ['-60s', '-45s', '-30s', '-15s', 'now']) expect(fullHtml).toContain(tick);
  });

  test('OperationLatency uses shared formatMs (negatives, 9.96ms promotion, seconds) and subcomponents are React.memo', () => {
    const html = renderToStaticMarkup(
      createElement(OperationLatency, {
        latency: {
          averages: { pushMs: -2, pullMs: 9.96, ackMs: 1500 },
          percentiles: {
            push: { p50: -1, p95: 9.96, p99: 1500 },
            pull: { p50: 1.2, p95: 10, p99: 20 },
            ack: { p50: 0, p95: 0, p99: 0 },
          },
        },
      })
    );
    expect(html).not.toContain('-2.0ms');
    expect(html).not.toContain('-1.0ms');
    expect(html).not.toContain('10.0ms');
    expect(html).toContain('10ms');
    expect(html).toContain('1.50s');

    const memoType = Symbol.for('react.memo');
    for (const Comp of [PerQueueMetrics, OperationLatency, MetricsStatusPanels]) {
      expect((Comp as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoType);
    }
  });
});
