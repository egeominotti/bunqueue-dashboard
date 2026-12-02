import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { Cron } from '../src/pages/Cron';
import { Logs } from '../src/pages/Logs';
import { Metrics } from '../src/pages/Metrics';
import { Overview } from '../src/pages/Overview';
import { QueueConfig } from '../src/pages/queue/QueueConfig';
import { QueueDetail } from '../src/pages/QueueDetail';
import { Queues } from '../src/pages/Queues';
import { S3Backup } from '../src/pages/S3Backup';
import { Usage } from '../src/pages/Usage';
import { ensureDom, settle } from './domSetup';
import { classicQueues } from './fixtures/classic-dashboard';

ensureDom();

const realFetch = globalThis.fetch;
const realConfirm = window.confirm;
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
  window.confirm = realConfirm;
  useConnectionStore.setState({
    activeProfileId: 'default',
    baseUrl: '/api',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Batch H — Classic pages UI behavior & signal forwarding', () => {
  test('BUG #5 & #6: QueueDetail shows Paused/Prioritized/Waiting Children, gates Live on recentJobsError with Retry, memoizes QueueConfig', async () => {
    expect((QueueConfig as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo')
    );
    let jobsFail = true;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/queues/summary')) {
        return Promise.resolve(
          json([
            {
              name: 'orders',
              paused: true,
              counts: {
                waiting: 0,
                prioritized: 3,
                active: 0,
                completed: 0,
                failed: 0,
                delayed: 0,
              },
            },
          ])
        );
      }
      if (url.includes('/dashboard/queues/orders?includeJobs=false')) {
        return Promise.resolve(
          json({
            ok: true,
            name: 'orders',
            paused: true,
            counts: {
              waiting: 0,
              active: 0,
              completed: 0,
              failed: 0,
              delayed: 0,
              paused: 9,
              prioritized: 3,
              'waiting-children': 4,
            },
            priorityCounts: {},
            dlqPreview: [],
            timestamp: Date.now(),
          })
        );
      }
      if (url.includes('/jobs/list')) {
        if (jobsFail) return Promise.resolve(json({ error: 'jobs down' }, 503));
        return Promise.resolve(
          json({ ok: true, jobs: [{ id: 'j-1', state: 'paused', createdAt: 1 }] })
        );
      }
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    const view = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/queues-classic/orders'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/queues-classic/:name',
            element: createElement(QueueDetail),
          })
        )
      )
    );
    await settle(25);
    expect(view.host.textContent).toContain('Paused');
    expect(view.host.textContent).toContain('9');
    expect(view.host.textContent).toContain('Prioritized');
    expect(view.host.textContent).toContain('Waiting Children');
    expect([...view.host.querySelectorAll('span')].some((s) => s.textContent === 'Live')).toBe(
      false
    );
    jobsFail = false;
    act(() => buttonByText(view.host, 'Retry').click());
    await settle(25);
    expect([...view.host.querySelectorAll('span')].some((s) => s.textContent === 'Live')).toBe(
      true
    );
    expect(view.host.textContent).toContain('j-1');
  });

  test('BUG #7: Queues surfaces overviewError in Live badge and OfflineBanner', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dashboard/queues?')) return Promise.resolve(json(classicQueues(0, 20)));
      if (url.endsWith('/dashboard')) return Promise.resolve(json({ error: 'overview down' }, 503));
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    const view = render(createElement(MemoryRouter, {}, createElement(Queues)));
    await settle(25);
    expect([...view.host.querySelectorAll('span')].some((s) => s.textContent === 'Live')).toBe(
      false
    );
    expect(view.host.textContent).toContain('overview down');
  });

  test('BUG #9: Overview, Queues, Metrics, Usage, S3Backup forward AbortSignal', async () => {
    const signals: AbortSignal[] = [];
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return new Promise<Response>(() => {});
    }) as typeof fetch;

    const views = [
      render(createElement(Overview)),
      render(createElement(MemoryRouter, {}, createElement(Queues))),
      render(createElement(Metrics)),
      render(createElement(Usage)),
      render(createElement(S3Backup)),
    ];
    await settle(15);
    expect(signals.length).toBeGreaterThanOrEqual(6);
    expect(signals.every((s) => !s.aborted)).toBe(true);
    for (const v of views) v.unmount();
    expect(signals.every((s) => s.aborted)).toBe(true);
  });

  test('BUG #13 & #14: Logs search labels event and Cron tracks removing as per-name Set', async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        json({ ok: true, queues: [], total: 0, limit: 500, offset: 0, timestamp: Date.now() })
      )) as typeof fetch;

    const logView = render(createElement(Logs));
    await settle(15);
    const input = logView.host.querySelector<HTMLInputElement>('[name="classic-activity-search"]')!;
    expect(input.placeholder).toBe('Search by event, queue, or job ID…');
    expect(input.getAttribute('aria-label')).toContain('event');
    logView.unmount();

    window.confirm = () => true;
    let resolveDeleteA!: (r: Response) => void;
    const deleteA = new Promise<Response>((r) => {
      resolveDeleteA = r;
    });
    const deleted: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'DELETE') {
        const name = url.split('/').pop()!;
        deleted.push(name);
        return name === 'cron-a' ? deleteA : Promise.resolve(json({ ok: true }));
      }
      return Promise.resolve(
        json({
          ok: true,
          crons: [
            { name: 'cron-a', queue: 'q', schedule: '* * * * *', nextRun: 1, executions: 1 },
            { name: 'cron-b', queue: 'q', schedule: '* * * * *', nextRun: 1, executions: 2 },
          ],
        })
      );
    }) as typeof fetch;

    const cronView = render(createElement(Cron));
    await settle(20);
    const buttons = [
      ...cronView.host.querySelectorAll<HTMLButtonElement>('button[aria-label^="Delete cron"]'),
    ];
    expect(buttons).toHaveLength(2);
    act(() => buttons[0]!.click());
    await settle(5);
    expect(buttons[0]!.disabled).toBe(true);
    expect(buttons[1]!.disabled).toBe(false);
    act(() => buttons[1]!.click());
    await settle(10);
    expect(deleted).toEqual(['cron-a', 'cron-b']);
    resolveDeleteA(json({ ok: true }));
    await settle(10);
  });
});
