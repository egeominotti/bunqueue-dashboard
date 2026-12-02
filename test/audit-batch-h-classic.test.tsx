import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { Dlq } from '../src/pages/Dlq';
import { discoverAllQueues, Jobs } from '../src/pages/Jobs';
import { Queues } from '../src/pages/Queues';
import { ensureDom, settle } from './domSetup';
import { classicOverview, classicQueues } from './fixtures/classic-dashboard';

ensureDom();

const realFetch = globalThis.fetch;
const mounted = new Set<() => void>();

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'content-type': 'application/json' } });

function render(element: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  let active = true;
  const unmount = () => {
    if (!active) return;
    active = false;
    act(() => root.unmount());
    host.remove();
    mounted.delete(unmount);
  };
  mounted.add(unmount);
  act(() => root.render(element));
  return { host, unmount };
}

function buttonByText(host: ParentNode, text: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  if (!found) throw new Error(`Missing button containing "${text}"`);
  return found;
}

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({
    activeProfileId: 'profile-a',
    baseUrl: 'http://server-a.test',
    token: 'alpha',
    agentToken: '',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const unmount of [...mounted]) unmount();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    activeProfileId: 'default',
    baseUrl: '/api',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Batch H — Classic pages cross-connection isolation & discovery', () => {
  test('BUG #2: discoverAllQueues pins one ServerRequestTarget across multi-page discovery', async () => {
    let resolvePage1!: (r: Response) => void;
    const page1 = new Promise<Response>((r) => {
      resolvePage1 = r;
    });
    const requests: Array<{ url: string; auth: string | null }> = [];
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, auth: new Headers(init?.headers).get('authorization') });
      const offset = Number(new URL(url).searchParams.get('offset'));
      if (offset === 0) return page1;
      return Promise.resolve(
        json({
          ok: true,
          queues: [{ name: 'q500', waiting: 0, delayed: 0, active: 0, dlq: 0, paused: false }],
          total: 501,
          limit: 500,
          offset: 500,
          timestamp: Date.now(),
        })
      );
    }) as typeof fetch;

    const promise = discoverAllQueues();
    await settle(5);
    useConnectionStore.setState({
      activeProfileId: 'profile-b',
      baseUrl: 'http://server-b.test',
      token: 'bravo',
    });
    resolvePage1(
      json({
        ok: true,
        queues: Array.from({ length: 500 }, (_, i) => ({
          name: `q${i}`,
          waiting: 0,
          delayed: 0,
          active: 0,
          dlq: 0,
          paused: false,
        })),
        total: 501,
        limit: 500,
        offset: 0,
        timestamp: Date.now(),
      })
    );
    const res = await promise;
    expect(res.queues).toHaveLength(501);
    expect(requests.every((r) => r.url.startsWith('http://server-a.test/'))).toBe(true);
    expect(requests.every((r) => r.auth === 'Bearer alpha')).toBe(true);
  });

  test('BUG #1 & #8: Jobs, Dlq, and Queues reset selection/page on render when connKey changes', async () => {
    const serverBRequests: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('http://server-b.test')) serverBRequests.push(url);
      if (url.includes('/dashboard/queues?')) {
        const u = new URL(url);
        const limit = Number(u.searchParams.get('limit'));
        const offset = Number(u.searchParams.get('offset'));
        if (url.startsWith('http://server-a.test')) {
          if (limit === 20) return Promise.resolve(json(classicQueues(offset, 20)));
          return Promise.resolve(
            json({
              ok: true,
              queues: [
                { name: 'alpha-only', waiting: 0, delayed: 0, active: 0, dlq: 30, paused: false },
              ],
              total: 1,
              limit,
              offset,
              timestamp: Date.now(),
            })
          );
        }
        return Promise.resolve(
          json({
            ok: true,
            queues: [
              { name: 'beta-only', waiting: 0, delayed: 0, active: 0, dlq: 0, paused: false },
            ],
            total: 1,
            limit,
            offset,
            timestamp: Date.now(),
          })
        );
      }
      if (url.endsWith('/dashboard')) return Promise.resolve(json(classicOverview()));
      if (url.includes('/jobs/list')) return Promise.resolve(json({ ok: true, jobs: [] }));
      if (url.includes('/dlq?')) {
        return Promise.resolve(
          json({
            ok: true,
            entries: Array.from({ length: 25 }, (_, i) => ({
              job: { id: `d-${i}` },
              enteredAt: 1,
              reason: 'err',
              error: null,
            })),
            total: 30,
          })
        );
      }
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jobs-classic?queue=alpha-only'] },
        createElement(Jobs)
      )
    );
    const dlqView = render(createElement(Dlq));
    const queuesView = render(createElement(MemoryRouter, {}, createElement(Queues)));
    await settle(25);
    act(() => buttonByText(dlqView.host, 'Next').click());
    act(() => buttonByText(queuesView.host, 'Next').click());
    await settle(15);

    serverBRequests.length = 0;
    act(() => {
      useConnectionStore.setState({
        activeProfileId: 'profile-b',
        baseUrl: 'http://server-b.test',
        token: 'bravo',
      });
    });
    await settle(30);

    expect(serverBRequests.some((u) => u.includes('alpha-only'))).toBe(false);
    expect(serverBRequests.some((u) => u.includes('offset=20'))).toBe(false);
    expect(serverBRequests.some((u) => u.includes('offset=25'))).toBe(false);
  });

  test('BUG #3, #4 & #12: Jobs resolves empty broker immediately, keeps fallback option, includes delayed in Total', async () => {
    let emptyBroker = true;
    let singleListCalls = 0;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dashboard/queues')) {
        return Promise.resolve(
          json({
            ok: true,
            queues: emptyBroker
              ? []
              : [{ name: 'real-q', waiting: 0, delayed: 0, active: 0, dlq: 0, paused: false }],
            total: emptyBroker ? 0 : 1,
            limit: 500,
            offset: 0,
            timestamp: Date.now(),
          })
        );
      }
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          json({
            ok: true,
            stats: { waiting: 1, active: 2, delayed: 5, totalCompleted: 10, totalFailed: 2 },
          })
        );
      }
      if (url.includes('/jobs/list')) {
        singleListCalls += 1;
        return Promise.resolve(json({ ok: true, jobs: [] }));
      }
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    const emptyView = render(createElement(MemoryRouter, {}, createElement(Jobs)));
    await settle(40);
    expect(emptyView.host.textContent).not.toContain('Loading jobs…');
    expect(emptyView.host.textContent).toContain('No jobs found.');
    const totalCard = [...emptyView.host.querySelectorAll('div')].find(
      (n) => n.textContent === 'Total'
    )?.parentElement;
    expect(totalCard?.textContent).toContain('20');
    emptyView.unmount();

    emptyBroker = false;
    singleListCalls = 0;
    const ghostView = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jobs-classic?queue=ghost-q'] },
        createElement(Jobs)
      )
    );
    await settle(30);
    const select = ghostView.host.querySelector<HTMLSelectElement>('[name="jobs-queue"]')!;
    expect(select.value).toBe('ghost-q');
    expect([...select.options].some((o) => o.value === 'ghost-q')).toBe(true);
    expect(singleListCalls).toBe(1);
  });
});
