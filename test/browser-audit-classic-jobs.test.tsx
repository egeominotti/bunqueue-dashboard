import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { Jobs } from '../src/pages/Jobs';
import { Metrics } from '../src/pages/Metrics';
import { Overview } from '../src/pages/Overview';
import { Usage } from '../src/pages/Usage';
import { ensureDom, settle } from './domSetup';
import { classicOverview } from './fixtures/classic-dashboard';

ensureDom();
const realFetch = globalThis.fetch;
let saved: ReturnType<typeof useConnectionStore.getState>;
const unmounts: Array<() => void> = [];

beforeEach(() => {
  ensureDom();
  saved = useConnectionStore.getState();
  useConnectionStore.setState({ baseUrl: 'http://server-a.test', token: '', refreshMs: 60_000 });
});
afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  globalThis.fetch = realFetch;
  useConnectionStore.setState(saved, true);
});

function mount(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(element));
  unmounts.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  return host;
}

const cardText = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll('div')].find((node) => node.textContent === label)?.parentElement
    ?.textContent ?? '';

describe('classic cumulative counters', () => {
  test('Overview, Usage and Metrics say their totals count since restart', async () => {
    globalThis.fetch = (async () => Response.json(classicOverview())) as typeof fetch;
    const overview = mount(createElement(Overview));
    const usage = mount(createElement(Usage));
    const metrics = mount(createElement(Metrics));
    await settle(20);
    for (const label of ['Completed', 'Failed']) {
      expect(cardText(overview, label)).toContain('since restart');
    }
    expect(cardText(overview, 'Waiting')).not.toContain('since restart');
    for (const label of ['Jobs Pushed', 'Jobs Completed', 'Jobs Failed', 'Jobs Pulled']) {
      expect(cardText(usage, label)).toContain('since restart');
    }
    expect(metrics.textContent).toContain('Totals since restart');
  });
});

describe('classic Jobs totals', () => {
  test('cumulative counters say they count since the broker restarted', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dashboard/queues')) {
        return Response.json({ ok: true, queues: [], total: 0, limit: 500, offset: 0 });
      }
      if (url.endsWith('/dashboard')) {
        const stats = { waiting: 18, active: 0, delayed: 0, totalCompleted: 200, totalFailed: 0 };
        return Response.json({ ok: true, stats });
      }
      return Response.json({ ok: true, jobs: [] });
    }) as typeof fetch;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(createElement(MemoryRouter, {}, createElement(Jobs))));
    unmounts.push(() => {
      act(() => root.unmount());
      host.remove();
    });
    await settle(30);
    const card = (label: string) =>
      [...host.querySelectorAll('div')].find((node) => node.textContent === label)?.parentElement
        ?.textContent ?? '';
    for (const label of ['Completed', 'Failed', 'Error Rate']) {
      expect(card(label)).toContain('since restart');
    }
    expect(card('Completed')).toContain('200');
    expect(card('Total')).toContain('218');
    expect(card('Waiting')).not.toContain('since restart');
  });
});
