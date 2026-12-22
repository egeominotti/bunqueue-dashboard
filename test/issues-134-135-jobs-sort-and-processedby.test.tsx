import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { api } from '../src/lib/api';
import { bq } from '../src/lib/bq';
import { demoApiResponse } from '../src/lib/demo/api';
import { JobsPro } from '../src/pages/control/JobsPro';
import { fetchQueueDetailSnapshot } from '../src/pages/control/queueDetail/model';
import { loadClassicQueueDetail } from '../src/pages/queue/queueDetailData';
import { ensureDom, settle } from './domSetup';

ensureDom();

const originalFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];
const json = (value: unknown, status = 200) => Response.json(value, { status });

function render(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(element));
  return { host, unmount };
}

function fireSelectChange(select: HTMLSelectElement, nextValue: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set?.call(
      select,
      nextValue
    );
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}

beforeEach(() => {
  useConnectionStore.setState({
    baseUrl: 'http://sort-proc.test',
    token: 'tok',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = originalFetch;
  useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '', refreshMs: 3000 });
});

describe('Issue #134 — newest-first default and sort toggle on jobs/list', () => {
  test('bq, targetClient, and classic api forward asc query parameter only when specified', async () => {
    const urls: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      urls.push(String(input));
      return Promise.resolve(json({ ok: true, jobs: [] }));
    }) as typeof fetch;

    await bq.jobsList('orders', ['waiting'], 25, 0, undefined, false);
    await bq.jobsList('orders', ['waiting'], 25, 0, undefined, true);
    const targetClient = bq.createServerTargetClient(bq.captureServerRequestTarget());
    await targetClient.jobsList('orders', undefined, 50, 0, false);
    await api.jobsList('orders', { states: ['completed'], limit: 12, offset: 0, asc: false });

    expect(urls).toEqual([
      'http://sort-proc.test/queues/orders/jobs/list?states=waiting&limit=25&offset=0&asc=false',
      'http://sort-proc.test/queues/orders/jobs/list?states=waiting&limit=25&offset=0&asc=true',
      'http://sort-proc.test/queues/orders/jobs/list?limit=50&offset=0&asc=false',
      'http://sort-proc.test/queues/orders/jobs/list?states=completed&limit=12&offset=0&asc=false',
    ]);
  });

  test('demo jobs/list honors asc=false newest-first and rejects malformed asc values', () => {
    const newest = demoApiResponse(
      '/queues/emails/jobs/list',
      'GET',
      '?limit=5&offset=0&asc=false'
    ) as {
      ok: boolean;
      jobs: Array<{ id: string; createdAt?: number }>;
    };
    const oldest = demoApiResponse(
      '/queues/emails/jobs/list',
      'GET',
      '?limit=5&offset=0&asc=true'
    ) as {
      ok: boolean;
      jobs: Array<{ id: string; createdAt?: number }>;
    };
    expect(newest.ok).toBe(true);
    expect(oldest.ok).toBe(true);
    expect(newest.jobs.length).toBeGreaterThan(1);
    expect(
      (newest.jobs[0]?.createdAt ?? 0) >= (newest.jobs[newest.jobs.length - 1]?.createdAt ?? 0)
    ).toBe(true);
    expect(
      (oldest.jobs[0]?.createdAt ?? 0) <= (oldest.jobs[oldest.jobs.length - 1]?.createdAt ?? 0)
    ).toBe(true);
    expect(newest.jobs[0]?.id).not.toBe(oldest.jobs[0]?.id);

    const invalid = demoApiResponse('/queues/emails/jobs/list', 'GET', '?asc=sideways') as {
      ok: boolean;
      error?: string;
    };
    expect(invalid.ok).toBe(false);
  });

  test('QueueDetailPro and classic QueueDetail request Recent jobs with asc=false', async () => {
    const listUrls: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/queues/summary')) {
        return Promise.resolve(
          json([
            {
              name: 'orders',
              paused: false,
              counts: {
                waiting: 1,
                active: 0,
                completed: 1,
                failed: 0,
                delayed: 0,
                prioritized: 0,
              },
            },
          ])
        );
      }
      if (url.includes('/dashboard/queues/orders')) {
        return Promise.resolve(
          json({
            ok: true,
            name: 'orders',
            paused: false,
            counts: {
              waiting: 1,
              active: 0,
              completed: 1,
              failed: 0,
              delayed: 0,
              prioritized: 0,
              'waiting-children': 0,
              paused: 0,
            },
            priorityCounts: {},
            dlqPreview: [],
            timestamp: 1,
          })
        );
      }
      if (url.includes('/queues/orders/jobs/list')) {
        listUrls.push(url);
        return Promise.resolve(json({ ok: true, jobs: [] }));
      }
      return Promise.resolve(json({ ok: false }, 500));
    }) as typeof fetch;

    await fetchQueueDetailSnapshot('orders', new AbortController().signal);
    await loadClassicQueueDetail('orders', new AbortController().signal);

    expect(listUrls).toHaveLength(2);
    expect(new URL(listUrls[0]!).searchParams.get('asc')).toBe('false');
    expect(new URL(listUrls[0]!).searchParams.get('limit')).toBe('12');
    expect(new URL(listUrls[1]!).searchParams.get('asc')).toBe('false');
    expect(new URL(listUrls[1]!).searchParams.get('limit')).toBe('12');
  });

  test('JobsPro defaults to newest-first (asc=false), toggles to oldest-first (asc=true), and forwards sort to CSV export', async () => {
    const listParams: Array<{ limit: string | null; offset: string | null; asc: string | null }> =
      [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/queues/summary')) {
        return Promise.resolve(
          json([
            {
              name: 'orders',
              paused: false,
              counts: {
                waiting: 2,
                active: 0,
                completed: 0,
                failed: 0,
                delayed: 0,
                prioritized: 0,
              },
            },
          ])
        );
      }
      if (url.pathname.endsWith('/stats')) return Promise.resolve(json({ ok: false }, 503));
      if (url.pathname.endsWith('/queues/orders/jobs/list')) {
        listParams.push({
          limit: url.searchParams.get('limit'),
          offset: url.searchParams.get('offset'),
          asc: url.searchParams.get('asc'),
        });
        return Promise.resolve(
          json({
            ok: true,
            jobs: [
              { id: 'job-newest', name: 'send', queue: 'orders', state: 'waiting', createdAt: 200 },
              { id: 'job-older', name: 'send', queue: 'orders', state: 'waiting', createdAt: 100 },
            ],
          })
        );
      }
      return Promise.resolve(json({ ok: false }, 500));
    }) as typeof fetch;

    let currentSearch = '';
    function Probe() {
      const location = useLocation();
      useLayoutEffect(() => {
        currentSearch = location.search;
      });
      return createElement(JobsPro);
    }

    const { host } = render(
      createElement(MemoryRouter, { initialEntries: ['/jobs?queue=orders'] }, createElement(Probe))
    );
    await settle(30);

    expect(listParams.at(-1)).toEqual({ limit: '25', offset: '0', asc: 'false' });
    const sortSelect = host.querySelector<HTMLSelectElement>('select[aria-label="Sort order"]');
    expect(sortSelect).not.toBeNull();
    expect(sortSelect?.value).toBe('newest');

    fireSelectChange(sortSelect!, 'oldest');
    await settle(30);

    expect(currentSearch).toContain('sort=oldest');
    expect(listParams.at(-1)).toEqual({ limit: '25', offset: '0', asc: 'true' });

    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const originalClick = window.HTMLAnchorElement.prototype.click;
    URL.createObjectURL = () => 'blob:sort-export';
    URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = () => {};
    try {
      const exportAll = [...host.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Export all matching CSV'
      )!;
      act(() => exportAll.click());
      await settle(30);
      expect(listParams.some((entry) => entry.limit === '100' && entry.asc === 'true')).toBe(true);
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      window.HTMLAnchorElement.prototype.click = originalClick;
    }

    fireSelectChange(sortSelect!, 'newest');
    await settle(30);

    expect(currentSearch).not.toContain('sort=');
    expect(listParams.at(-1)).toEqual({ limit: '25', offset: '0', asc: 'false' });
  });
});
