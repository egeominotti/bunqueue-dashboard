import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useAlertRuntimeStore } from '../src/components/dashboard/stores/alertRuntimeStore';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { DiscoveryResults } from '../src/features/discovery/DiscoveryResults';
import type { DiscoveryRow, ScanReport } from '../src/features/discovery/model';
import { SCAN_LIMITS } from '../src/features/discovery/scanner';
import { alertConnectionIdentity } from '../src/lib/useAlertEngine';
import { Alerts } from '../src/pages/Alerts';
import { DlqQueueGrid } from '../src/pages/control/dlq/DlqProControls';
import { QueueWorkersCard } from '../src/pages/control/queue/QueueWorkersCard';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(createElement(MemoryRouter, null, element)));
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  return host;
}

const click = (host: HTMLElement, label: string) => {
  const button = [...host.querySelectorAll('button')].find((item) => item.textContent === label);
  if (!button) throw new Error(`Missing button ${label}`);
  act(() => button.click());
};

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useAlertRuntimeStore.setState({ breaching: [] });
});

describe('lists that used to render everything now page', () => {
  test('DLQ queue grid shows 20 cards a page and opens on the selected queue', () => {
    const queues = Array.from({ length: 45 }, (_, index) => ({ name: `q-${index + 1}`, dlq: 3 }));
    const selected: string[] = [];
    const host = mount(
      createElement(DlqQueueGrid, { queues, queue: 'q-1', onSelect: (name) => selected.push(name) })
    );
    const cards = () => [...host.querySelectorAll('.grid button')].map((card) => card.textContent);
    expect(cards()).toHaveLength(20);
    expect(host.textContent).toContain('1–20 of 45 queues');
    click(host, 'Next');
    click(host, 'Next');
    expect(cards()).toEqual(['q-413', 'q-423', 'q-433', 'q-443', 'q-453']);
    act(() => host.querySelector<HTMLButtonElement>('.grid button')?.click());
    expect(selected).toEqual(['q-41']);

    const jumped = mount(
      createElement(DlqQueueGrid, { queues, queue: 'q-30', onSelect: () => {} })
    );
    expect(jumped.textContent).toContain('21–40 of 45 queues');
  });

  test('search results page through every match a scan keeps', () => {
    expect(SCAN_LIMITS.results).toBe(SCAN_LIMITS.jobs);
    const source = {
      id: 'p',
      name: 'Local',
      baseUrl: 'http://srv',
      token: '',
    } as DiscoveryRow['source'];
    const rows: DiscoveryRow[] = Array.from({ length: 60 }, (_, index) => ({
      source,
      queue: 'orders',
      state: 'failed',
      job: { id: `job-${index + 1}` } as DiscoveryRow['job'],
    }));
    const report: ScanReport = {
      rows,
      coverage: [],
      inspectedJobs: 60,
      scannedQueues: 1,
      requests: 1,
      matches: 60,
      partial: false,
      cancelled: false,
      limitsHit: [],
      elapsedMs: 1,
    };
    const host = mount(createElement(DiscoveryResults, { report }));
    expect(host.querySelectorAll('tbody tr')).toHaveLength(25);
    expect(host.textContent).toContain('1–25 of 60 matches');
    click(host, 'Next');
    click(host, 'Next');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(host.querySelector('tbody tr')?.textContent).toContain('job-51');
  });

  test('long queue and job names stay on one line with the full name on hover', () => {
    const queue = 'audit-layout-check-very-long-queue-name-for-overview-truncation-0001';
    const report: ScanReport = {
      rows: [
        {
          source: { id: 'p', name: 'Local', baseUrl: 'http://srv', token: '' },
          queue,
          state: 'waiting',
          job: { id: 'job-1', name: 'layout-probe' },
        } as DiscoveryRow,
      ],
      coverage: [],
      inspectedJobs: 1,
      scannedQueues: 1,
      requests: 1,
      matches: 1,
      partial: false,
      cancelled: false,
      limitsHit: [],
      elapsedMs: 1,
    };
    const host = mount(createElement(DiscoveryResults, { report }));
    const clipped = host.querySelector<HTMLElement>(`tbody [title="${queue}"]`);
    expect(clipped?.className).toContain('truncate');
    expect(host.querySelector('tbody [title="layout-probe"]')?.className).toContain('truncate');
    expect(host.querySelector('tbody td')?.className).toContain('whitespace-nowrap');
  });

  test('triggered alerts page 25 at a time', () => {
    const { baseUrl, token } = useConnectionStore.getState();
    useAlertRuntimeStore.setState({
      connectionIdentity: alertConnectionIdentity(baseUrl, token),
      status: 'live',
      breaching: Array.from({ length: 60 }, (_, index) => ({
        ruleId: `rule-${index + 1}`,
        ruleName: `Backlog ${index + 1}`,
        metricLabel: 'Waiting',
        operator: '>=',
        threshold: 10,
        queue: 'orders',
        value: 42,
        at: Date.now(),
      })) as never,
    });
    const host = mount(createElement(Alerts));
    const table = () => host.querySelector('section table');
    expect(table()?.querySelectorAll('tbody tr')).toHaveLength(25);
    expect(host.textContent).toContain('1–25 of 60 triggered alerts');
    click(host, 'Next');
    expect(table()?.querySelector('tbody tr')?.textContent).toContain('Backlog 26');
  });

  test('queue detail pages its workers 10 at a time', async () => {
    useConnectionStore.setState({ baseUrl: 'http://srv', token: '', refreshMs: 60_000 });
    globalThis.fetch = ((input: RequestInfo | URL) => {
      if (new URL(String(input)).pathname.endsWith('/workers')) {
        return Promise.resolve(
          Response.json({
            ok: true,
            workers: Array.from({ length: 23 }, (_, index) => ({
              id: `wrk-${index + 1}`,
              name: `worker-${index + 1}`,
              concurrency: 5,
              activeJobs: 1,
              processedJobs: 10,
              failedJobs: 0,
            })),
          })
        );
      }
      return Promise.resolve(Response.json({ ok: true, counts: {} }));
    }) as typeof fetch;
    const host = mount(createElement(QueueWorkersCard, { queue: 'orders' }));
    await settle(20);
    expect(host.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(host.textContent).toContain('1–10 of 23 workers');
    click(host, 'Next');
    click(host, 'Next');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(3);
  });
});
