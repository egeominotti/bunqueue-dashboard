import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { FailureDiagnostics } from '../src/features/discovery/FailureDiagnostics';
import { WorkersPro } from '../src/pages/control/WorkersPro';
import { Jobs } from '../src/pages/Jobs';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const origState = useConnectionStore.getState();
const cleanups: Array<() => void> = [];

function mount(element: ReactElement, path = '/') {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(createElement(MemoryRouter, { initialEntries: [path] }, element)));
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

/** Echoes the requested page window, as the broker does. */
const queuesPage = (url: string, names: string[]) => ({
  ok: true,
  queues: names.map((name) => ({ name, waiting: 0, delayed: 0, active: 0, dlq: 0, paused: false })),
  total: names.length,
  limit: Number(new URL(url).searchParams.get('limit') ?? 500),
  offset: Number(new URL(url).searchParams.get('offset') ?? 0),
  timestamp: 1,
});

beforeEach(() =>
  useConnectionStore.setState({
    profiles: [{ id: 'p1', name: 'P1', baseUrl: 'http://srv', agentBaseUrl: 'http://agent' }],
    activeProfileId: 'p1',
    baseUrl: 'http://srv',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  })
);
afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState(origState, true);
});

describe('pages that used to cut their lists now page', () => {
  test('classic Jobs pages through every job it loaded instead of stopping at 100', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dashboard/queues'))
        return Promise.resolve(Response.json(queuesPage(url, ['emails'])));
      if (url.includes('/jobs/list')) {
        return Promise.resolve(
          Response.json({
            ok: true,
            jobs: Array.from({ length: 40 }, (_, index) => ({
              id: `job-${index + 1}`,
              name: 'send',
              state: 'waiting',
              createdAt: 1_000_000 - index,
            })),
          })
        );
      }
      return Promise.resolve(Response.json({ ok: true, stats: {} }));
    }) as typeof fetch;
    const host = mount(createElement(Jobs), '/jobs-classic?queue=emails');
    await settle(40);
    expect(host.querySelectorAll('tbody tr')).toHaveLength(25);
    expect(host.textContent).toContain('1–25 of 40 jobs');
    expect(host.textContent).not.toContain('showing the newest');
    click(host, 'Next');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(15);
  });

  test('Workers lists every quarantined registration, 20 a page', async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        Response.json({
          ok: true,
          stats: {},
          data: {
            workers: Array.from({ length: 45 }, (_, index) => ({
              id: `bad-${index + 1}`,
              queues: null,
            })),
          },
        })
      )) as unknown as typeof fetch;
    const host = mount(createElement(WorkersPro));
    await settle(20);
    const items = () => host.querySelectorAll('[role="alert"] li');
    expect(items()).toHaveLength(20);
    expect(host.textContent).toContain('1–20 of 45 quarantined registrations');
    click(host, 'Next');
    click(host, 'Next');
    expect(items()).toHaveLength(5);
    expect(items()[0]?.textContent).toContain('bad-41');
  });

  test('Failure diagnostics shows 10 error groups a page', async () => {
    const words = [
      'alpha',
      'bravo',
      'charlie',
      'delta',
      'echo',
      'foxtrot',
      'golf',
      'hotel',
      'india',
      'juliet',
      'kilo',
      'lima',
    ];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dashboard/queues'))
        return Promise.resolve(Response.json(queuesPage(url, ['orders'])));
      if (url.includes('/dlq?'))
        return Promise.resolve(Response.json({ ok: true, entries: [], total: 0 }));
      return Promise.resolve(
        Response.json({
          ok: true,
          jobs: words.map((word, index) => ({
            id: `failed-${index + 1}`,
            state: 'failed',
            failedReason: `upstream ${word} refused the request`,
          })),
        })
      );
    }) as typeof fetch;
    const host = mount(createElement(FailureDiagnostics));
    await settle(20);
    const groups = () => (host.textContent ?? '').split('Example jobs:').length - 1;
    expect(groups()).toBe(10);
    expect(host.textContent).toContain('1–10 of 12 error groups');
    click(host, 'Next');
    expect(groups()).toBe(2);
  });
});
