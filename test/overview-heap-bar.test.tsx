import { afterEach, describe, expect, test } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { CyberTelemetryDeck } from '../src/pages/control/overview/CyberTelemetryDeck';
import type { OverviewSnapshot } from '../src/pages/control/overview/model';
import { ensureDom } from './domSetup';

ensureDom();
const undo: Array<() => void> = [];

afterEach(() => {
  for (const fn of undo.splice(0).reverse()) fn();
});

function snapshotWith(memory: { rss: number; heapUsed?: number; heapTotal?: number }) {
  return {
    overview: {
      stats: { waiting: 0, active: 0, delayed: 0, completed: 0, dlq: 0, uptime: 60_000 },
      throughput: { pushPerSec: 0, pullPerSec: 0, completePerSec: 0, failPerSec: 0 },
      memory,
      crons: { total: 0 },
      workers: { active: 0, total: 0 },
      percentiles: {
        push: { p50: 0, p95: 0, p99: 0 },
        pull: { p50: 0, p95: 0, p99: 0 },
        ack: { p50: 0, p95: 0, p99: 0 },
      },
    },
    queuesTotal: 0,
    details: [],
    failedTotal: 0,
    readyTotal: 0,
  } as unknown as OverviewSnapshot;
}

function renderHeap(memory: { rss: number; heapUsed?: number; heapTotal?: number }) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  undo.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() =>
    root.render(
      <MemoryRouter>
        <CyberTelemetryDeck snapshot={snapshotWith(memory)} rate={null} sparkPoints={[]} />
      </MemoryRouter>
    )
  );
  const bar = host.querySelector<HTMLElement>('[aria-label^="Heap"], [aria-label^="RSS"]');
  if (!bar) throw new Error('heap bar not rendered');
  return { host, bar, row: bar.parentElement as HTMLElement };
}

describe('Overview heap bar', () => {
  // Bun (JavaScriptCore) reports a heapTotal that is not a capacity limit: on a
  // healthy idle broker it equals heapUsed, and it can even be lower than heapUsed.
  test('never paints a pressure warning from heapUsed / heapTotal', () => {
    for (const memory of [
      { rss: 24, heapUsed: 5, heapTotal: 5 },
      { rss: 50, heapUsed: 26, heapTotal: 9 },
    ]) {
      const { bar } = renderHeap(memory);
      const painted = [...bar.querySelectorAll('span')].map((span) => span.className).join(' ');
      expect(painted).not.toContain('bg-danger');
      expect(painted).not.toContain('bg-amber');
    }
  });

  test('scales heap against resident memory and labels both values', () => {
    const { bar, row } = renderHeap({ rss: 50, heapUsed: 26, heapTotal: 9 });
    expect(bar.getAttribute('aria-label')).toBe('Heap 26 MB of 50 MB resident memory');
    const widths = [...bar.querySelectorAll<HTMLElement>('span')].map((s) => s.style.width);
    expect(widths).toEqual(['52.00%']);
    expect(row.textContent).toContain('26M');
    expect(row.textContent).not.toContain('26/9M');
  });

  test('falls back to resident memory alone when the broker omits heap figures', () => {
    const { bar, row } = renderHeap({ rss: 40 });
    expect(bar.getAttribute('aria-label')).toBe('RSS memory 40 MB');
    expect(row.textContent).toContain('40M');
  });
});
