import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BenchmarkResults } from '../src/pages/control/benchmark/BenchmarkResults';
import { DEFAULT_CONFIG } from '../src/pages/control/benchmark/engine';
import {
  EMPTY_LIVE,
  freshBenchmarkStats,
  summarizeRun,
} from '../src/pages/control/benchmark/runtimeState';

function results(live: typeof EMPTY_LIVE, summary: ReturnType<typeof summarizeRun> | null) {
  return renderToStaticMarkup(
    createElement(BenchmarkResults, {
      heading: summary ? 'Result' : 'Running',
      pollBaseUrl: '/api',
      etaText: '',
      shown: DEFAULT_CONFIG,
      shownWorkers: 1,
      producePct: 100,
      drainPct: 100,
      durationPct: 0,
      live,
      summary,
    })
  );
}

describe('benchmark result rates', () => {
  test('a finished run shows its averages instead of a zero live rate', () => {
    const stats = freshBenchmarkStats();
    stats.pushed = 200;
    stats.completed = 200;
    const summary = summarizeRun(stats, 59);
    const html = results({ ...EMPTY_LIVE, pushed: 200, completed: 200 }, summary);
    expect(html).toContain('Avg push/s');
    expect(html).toContain('Avg done/s');
    expect(html).not.toContain('Push/sec');
    expect(html).toContain('3.4K');
  });

  test('a running benchmark keeps the live per-second rates', () => {
    const html = results({ ...EMPTY_LIVE, pushPerSec: 1500, donePerSec: 900 }, null);
    expect(html).toContain('Push/sec');
    expect(html).toContain('Done/sec');
    expect(html).not.toContain('Avg push/s');
    expect(html).toContain('1.5K');
  });
});
