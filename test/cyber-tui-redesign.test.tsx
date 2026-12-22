import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, type ReactElement, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { useGlobalModalStore } from '../src/components/dashboard/stores/globalModalStore';
import { useThemeStore } from '../src/components/dashboard/stores/themeStore';
import { CyberKeybar, QUICK_VIEWS } from '../src/components/layout/CyberKeybar';
import { StatusFooter } from '../src/components/layout/StatusFooter';
import { Topbar } from '../src/components/layout/Topbar';
import { DotMatrixSparkline } from '../src/components/ui/DotMatrixSparkline';
import { SegmentedBar } from '../src/components/ui/SegmentedBar';
import { useCyberListNav } from '../src/lib/useCyberListNav';
import { CyberTelemetryDeck } from '../src/pages/control/overview/CyberTelemetryDeck';
import type { OverviewSnapshot, QueueHealth } from '../src/pages/control/overview/model';
import { OverviewQueueTable } from '../src/pages/control/overview/OverviewQueueTable';
import { ensureDom } from './domSetup';

ensureDom();
const undo: Array<() => void> = [];
const initConn = useConnectionStore.getState();

function mount(el: ReactElement, path?: string) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  undo.push(unmount);
  act(() => root.render(path ? <MemoryRouter initialEntries={[path]}>{el}</MemoryRouter> : el));
  return { host, unmount };
}

const fire = (target: EventTarget, ev: Event) => act(() => void target.dispatchEvent(ev));

beforeEach(() => {
  ensureDom();
  useGlobalModalStore.getState().reset();
  useConnectionStore.setState(initConn, true);
  useThemeStore.setState({ theme: 'cyber' });
});

afterEach(() => {
  for (const fn of undo.splice(0).reverse()) fn();
  useGlobalModalStore.getState().reset();
  useConnectionStore.setState(initConn, true);
  useThemeStore.setState({ theme: 'cyber' });
});

describe('Cyber TUI primitives & shell navigation', () => {
  test('SegmentedBar computes proportional widths, ignores non-positive values, and sets aria-label', () => {
    const { host } = mount(
      <SegmentedBar
        ariaLabel="Queue load"
        total={100}
        size="md"
        segments={[
          { key: 'a', value: 25, colorClass: 'bg-success', label: 'Active' },
          { key: 'zero', value: 0, colorClass: 'bg-cyan', label: 'Zero' },
          { key: 'neg', value: -5, colorClass: 'bg-warning', label: 'Negative' },
          { key: 'f', value: 50, colorClass: 'bg-danger', label: 'Failed' },
        ]}
      />
    );
    const bar = host.querySelector('[role="img"]');
    expect(bar?.getAttribute('aria-label')).toBe('Queue load');
    expect(bar?.className).toContain('cyber-stipple');
    const spans = [...host.querySelectorAll('span')];
    expect(spans).toHaveLength(2);
    expect(spans[0]?.getAttribute('style')).toContain('25.00%');
    expect(spans[1]?.getAttribute('style')).toContain('50.00%');
  });

  test('DotMatrixSparkline renders bands, hover readout, and accessible summary', () => {
    const { host } = mount(
      <DotMatrixSparkline
        points={[0, 12, -3, 48, 24]}
        columns={8}
        rows={6}
        ariaLabel="Throughput matrix"
      />
    );
    expect(host.querySelector('.sr-only')?.textContent).toBe('latest 24.0/s, peak 48.0/s');
    const svg = host.querySelector('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, width: 160, top: 0, height: 60 }) as DOMRect;
    fire(svg, new window.PointerEvent('pointermove', { clientX: 150, bubbles: true }));
    expect(host.textContent).toContain('24.0/s');
    fire(svg, new window.PointerEvent('pointerout', { bubbles: true }));

    const empty = mount(<DotMatrixSparkline points={[]} columns={4} rows={4} />);
    expect(empty.host.querySelector('.sr-only')?.textContent).toBe('no samples yet');
  });

  test('CyberKeybar navigates with keys 1-8, opens palette with :, and ignores editable/modal targets', () => {
    let loc = '/';
    let paletteOpens = 0;
    const onOpen = () => {
      paletteOpens += 1;
    };
    window.addEventListener('command-palette:open', onOpen);
    undo.push(() => window.removeEventListener('command-palette:open', onOpen));

    function Harness() {
      const { pathname } = useLocation();
      useLayoutEffect(() => {
        loc = pathname;
      });
      return (
        <div>
          <CyberKeybar />
          <input id="inp" />
        </div>
      );
    }

    const { host } = mount(<Harness />, '/');
    expect(host.querySelectorAll('a')).toHaveLength(QUICK_VIEWS.length);

    fire(window, new window.KeyboardEvent('keydown', { key: '2', bubbles: true }));
    expect(loc).toBe('/queues');

    fire(window, new window.KeyboardEvent('keydown', { key: '5', bubbles: true }));
    expect(loc).toBe('/dlq');

    fire(window, new window.KeyboardEvent('keydown', { key: ':', bubbles: true }));
    expect(paletteOpens).toBe(1);

    // Ignored when dispatched from an editable input or while a modal is active.
    const inp = host.querySelector('#inp') as HTMLInputElement;
    fire(inp, new window.KeyboardEvent('keydown', { key: '3', bubbles: true }));
    expect(loc).toBe('/dlq');

    useGlobalModalStore.getState().request('command-palette');
    fire(window, new window.KeyboardEvent('keydown', { key: '4', bubbles: true }));
    expect(loc).toBe('/dlq');
  });

  test('StatusFooter displays active node & dispatches :cmd; Topbar toggles theme chip', () => {
    let opens = 0;
    const onOpen = () => {
      opens += 1;
    };
    window.addEventListener('command-palette:open', onOpen);
    undo.push(() => window.removeEventListener('command-palette:open', onOpen));

    const { host } = mount(
      <div>
        <Topbar />
        <StatusFooter />
      </div>,
      '/queues'
    );
    expect(host.textContent).toContain('/queues');
    expect(host.textContent).toContain('[cyber]');

    const buttons = [...host.querySelectorAll('button')];
    const cmdBtn = buttons.find((b) => b.textContent?.trim() === ':cmd');
    const themeBtn = buttons.find((b) => b.textContent?.includes('[cyber]'));
    act(() => cmdBtn?.click());
    expect(opens).toBe(1);

    act(() => themeBtn?.click());
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(host.textContent).toContain('[dark]');
    expect(themeBtn?.getAttribute('title')).toBe('Dark theme. Switch to Light');
    act(() => themeBtn?.click());
    expect(useThemeStore.getState().theme).toBe('light');
    expect(host.textContent).toContain('[light]');
    act(() => themeBtn?.click());
    expect(useThemeStore.getState().theme).toBe('cyber');
  });

  test('useCyberListNav moves with j/k/arrows and invokes inspect and secondary callbacks', () => {
    const inspected: string[] = [];
    const secondary: string[] = [];

    function Harness() {
      const nav = useCyberListNav({
        items: ['alpha', 'beta', 'gamma'],
        onInspect: (v) => inspected.push(v),
        onSecondary: (v) => secondary.push(v),
      });
      return <div data-selected={nav.selected}>{nav.selectedIdx}</div>;
    }

    const { host } = mount(<Harness />);
    expect(host.querySelector('[data-selected]')?.getAttribute('data-selected')).toBe('alpha');
    fire(window, new window.KeyboardEvent('keydown', { key: 'j', bubbles: true }));
    expect(host.querySelector('[data-selected]')?.getAttribute('data-selected')).toBe('beta');
    fire(window, new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(host.querySelector('[data-selected]')?.getAttribute('data-selected')).toBe('gamma');
    fire(window, new window.KeyboardEvent('keydown', { key: 'k', bubbles: true }));
    expect(host.querySelector('[data-selected]')?.getAttribute('data-selected')).toBe('beta');
    fire(window, new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fire(window, new window.KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    expect(inspected).toEqual(['beta']);
    expect(secondary).toEqual(['beta']);
  });

  test('CyberTelemetryDeck and OverviewQueueTable render telemetry, percentiles, heap, and row nav', () => {
    const details: QueueHealth[] = [
      {
        name: 'billing-webhooks',
        paused: false,
        counts: {
          waiting: 172,
          prioritized: 12,
          active: 1,
          completed: 500,
          failed: 49,
          delayed: 28,
        },
      },
      {
        name: 'pdf-render',
        paused: true,
        counts: { waiting: 68, prioritized: 0, active: 0, completed: 120, failed: 0, delayed: 82 },
      },
    ];
    const snapshot: OverviewSnapshot = {
      overview: {
        stats: {
          active: 4,
          completed: 999,
          delayed: 178,
          dlq: 51,
          totalPushed: 5000,
          totalPulled: 4800,
          uptime: 3600_000,
        },
        throughput: { pushPerSec: 1900, pullPerSec: 1700, completePerSec: 1700, failPerSec: 14 },
        memory: { rss: 238, heapUsed: 124, heapTotal: 192 },
        crons: { total: 3 },
        workers: { active: 3, total: 4 },
        percentiles: {
          push: { p50: 0.3, p95: 1.1, p99: 1.9 },
          pull: { p50: 0.2, p95: 0.7, p99: 1.4 },
          ack: { p50: 0.4, p95: 1.2, p99: 3.0 },
        },
      },
      queuesTotal: 5,
      details,
      failedTotal: 49,
      readyTotal: 414,
    };

    let loc = '/';
    function View() {
      const { pathname, search } = useLocation();
      useLayoutEffect(() => {
        loc = `${pathname}${search}`;
      });
      return (
        <div>
          <CyberTelemetryDeck snapshot={snapshot} rate={0.001} sparkPoints={[800, 1900, 2400]} />
          <OverviewQueueTable details={details} />
        </div>
      );
    }

    const { host } = mount(<View />, '/');
    expect(host.textContent).toContain('THROUGHPUT');
    expect(host.textContent).toContain('LATENCY (ms)');
    expect(host.textContent).toContain('TOTALS');
    expect(host.textContent).toContain('Workers 3/4');
    expect(host.textContent).toContain('124M');
    expect(host.textContent).toContain('RUNNING');
    expect(host.textContent).toContain('PAUSED');

    fire(window, new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fire(window, new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(loc).toBe('/queues/pdf-render');
  });
});
