import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import {
  captureConnectionProfileTarget,
  useConnectionStore,
} from '../src/components/dashboard/stores/connectionStore';
import { DiscoveryFilters } from '../src/features/discovery/DiscoveryFilters';
import { DiscoveryResults } from '../src/features/discovery/DiscoveryResults';
import { FailureDiagnostics } from '../src/features/discovery/FailureDiagnostics';
import { groupFailures } from '../src/features/discovery/failureGroups';
import { GlobalSearch } from '../src/features/discovery/GlobalSearch';
import { matchesJob } from '../src/features/discovery/matching';
import type { DiscoveryQuery, DiscoveryRow } from '../src/features/discovery/model';
import { SavedViews } from '../src/features/discovery/SavedViewControls';
import { scanJobs } from '../src/features/discovery/scanner';
import { useDiscovery } from '../src/features/discovery/useDiscovery';
import { ensureDom, renderHook, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const origState = useConnectionStore.getState();
const cleanups: Array<() => void> = [];
const json = (v: unknown) => Response.json(v);
const qPage = (names: string[]) => ({
  ok: true,
  queues: names.map((name) => ({ name, waiting: 0, delayed: 0, active: 0, dlq: 0, paused: false })),
  total: names.length,
  limit: 100,
  offset: 0,
  timestamp: 1,
});
const makeReport = (rows: DiscoveryRow[]) => ({
  rows,
  coverage: [],
  inspectedJobs: rows.length,
  scannedQueues: 1,
  requests: 1,
  matches: rows.length,
  partial: false,
  cancelled: false,
  limitsHit: [] as [],
  elapsedMs: 1,
});

function render(el: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(el));
  return { host, unmount };
}

const renderAt = (path: string, el: ReactElement) =>
  render(createElement(MemoryRouter, { initialEntries: [path] }, el));

function setVal(el: HTMLInputElement | HTMLSelectElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set?.call(el, value);
    if (el.tagName === 'SELECT') el.dispatchEvent(new window.Event('change', { bubbles: true }));
    else {
      const k = Object.getOwnPropertyNames(el).find((n) => n.startsWith('__reactProps$'))!;
      (el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[k].onChange?.({
        target: el,
        currentTarget: el,
      });
    }
  });
}

const submitForm = (host: HTMLElement) => {
  const ev = new window.Event('submit', { bubbles: true, cancelable: true });
  act(() => host.querySelector('form')!.dispatchEvent(ev));
};

beforeEach(() => {
  window.localStorage.clear();
  useConnectionStore.setState({
    ...origState,
    profiles: [{ id: 'p1', name: 'P1', baseUrl: 'http://disc.test', agentBaseUrl: 'http://a' }],
    activeProfileId: 'p1',
    baseUrl: 'http://disc.test',
    token: '',
    agentToken: '',
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState(origState);
  window.localStorage.clear();
});

describe('Batch F — Discovery', () => {
  test('BUG-11: skips DLQ on incompatible states and clears includeDlq', async () => {
    const urls: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      urls.push(u);
      if (u.includes('/dashboard/queues')) return Promise.resolve(json(qPage(['orders'])));
      if (u.includes('/dlq?')) return Promise.resolve(json({ ok: true, entries: [], total: 0 }));
      return Promise.resolve(json({ ok: true, jobs: [] }));
    }) as typeof fetch;

    const src = captureConnectionProfileTarget('p1')!;
    await scanJobs([src], { state: 'waiting', includeDlq: true }, new AbortController().signal);
    expect(urls.some((u) => u.includes('/dlq'))).toBe(false);

    let search = '';
    function Screen() {
      const location = useLocation();
      useLayoutEffect(() => {
        search = location.search;
      });
      return createElement(GlobalSearch);
    }
    const { host } = renderAt('/?state=failed&includeDlq=true', createElement(Screen));
    await settle(15);
    setVal(host.querySelector('select')!, 'waiting');
    await settle(10);
    expect(search).not.toContain('includeDlq');
  });

  test('BUG-12: agentToken invalidates scan; unexpected error settles fallback', async () => {
    let held: AbortSignal | null | undefined;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/dashboard/queues'))
        return Promise.resolve(json(qPage(['orders'])));
      held = init?.signal;
      return new Promise<Response>(() => {});
    }) as typeof fetch;

    const hook = renderHook(() => useDiscovery({}));
    cleanups.push(hook.unmount);
    await settle(5);
    const before = held;
    act(() => useConnectionStore.getState().setAgentToken('agent-rotated'));
    await settle(5);
    expect(before?.aborted).toBe(true);
    expect(hook.result.current.report).toBeNull();

    const realTimeout = AbortSignal.timeout;
    AbortSignal.timeout = (() => {
      throw new Error('unsupported');
    }) as typeof AbortSignal.timeout;
    try {
      const errHook = renderHook(() => useDiscovery({}));
      cleanups.push(errHook.unmount);
      await settle(5);
      expect(errHook.result.current.loading).toBe(false);
      expect(errHook.result.current.report?.partial).toBe(true);
    } finally {
      AbortSignal.timeout = realTimeout;
    }
  });

  test('BUG-13: SavedViews ignores whitespace Enter, clears name, sanitizes', () => {
    const loaded: DiscoveryQuery[] = [];
    const { host } = render(
      createElement(SavedViews, {
        query: { text: 'ok', token: 'secret' } as unknown as DiscoveryQuery,
        onLoad: (q) => loaded.push(q),
      })
    );
    const input = host.querySelector('input')!;
    setVal(input, '   ');
    submitForm(host);
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(0);

    setVal(input, '  My View  ');
    submitForm(host);
    expect(input.value).toBe('');
    const viewBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'My View'
    )!;
    act(() => viewBtn.click());
    expect(loaded).toEqual([{ text: 'ok' }]);
  });

  test('BUG-14 & PERF-8: malformed fields & Invalid Date guard', async () => {
    const badRow = {
      source: captureConnectionProfileTarget('p1')!,
      queue: 'orders',
      state: 'failed',
      job: {
        id: 'j-bad',
        failedReason: { nope: true },
        stacktrace: 'not-array',
        createdAt: 1e20,
        completedAt: 1e20,
        timeline: [
          { state: 'failed', timestamp: 500 },
          { state: 'completed', timestamp: 900 },
        ],
      },
      dlq: { error: 123, reason: null, attempts: 'bad', enteredAt: 1e20 },
    } as unknown as DiscoveryRow;
    const g = groupFailures([badRow])[0]!;
    expect(g.message).toBe('Failure text unavailable');
    expect([g.firstStackLine, g.lastObservedAt]).toEqual(['', 500]);

    const r1 = renderAt('/', createElement(DiscoveryResults, { report: makeReport([badRow]) }));
    expect(r1.host.textContent).toContain('Unknown');
    expect(r1.host.textContent).not.toContain('Invalid Date');

    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('/dashboard/queues')) return Promise.resolve(json(qPage(['orders'])));
      if (u.includes('/dlq?')) return Promise.resolve(json({ ok: true, entries: [], total: 0 }));
      return Promise.resolve(
        json({ ok: true, jobs: [{ id: 'f1', state: 'failed', completedAt: 1e20 }] })
      );
    }) as typeof fetch;
    const r2 = renderAt('/', createElement(FailureDiagnostics));
    await settle(15);
    expect(r2.host.textContent).toContain('Unknown');
    expect(r2.host.textContent).not.toContain('Invalid Date');
  });

  test('BUG-15 & PERF-1: debounces, preserves "-", trims, flushes on Enter', async () => {
    const changes: DiscoveryQuery[] = [];
    function Harness() {
      const [q, setQ] = useState<DiscoveryQuery>({});
      const onChange = (next: DiscoveryQuery) => {
        changes.push(next);
        setQ(next);
      };
      return createElement(DiscoveryFilters, { query: q, onChange });
    }
    const { host } = render(createElement(Harness));
    const [textIn, queueIn, prioIn] = [...host.querySelectorAll('input')];
    setVal(queueIn!, '  ord');
    setVal(queueIn!, '  orders  ');
    setVal(prioIn!, '-');
    expect([prioIn!.value, changes.length]).toEqual(['-', 0]);
    setVal(prioIn!, '-5');
    await settle(290);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ queue: 'orders', minPriority: -5 });

    setVal(textIn!, '  needle  ');
    submitForm(host);
    expect(changes).toHaveLength(2);
    expect(changes[1]?.text).toBe('needle');
  });

  test('PERF-3 & PERF-6: zero JSON.stringify keys in scanner; row-scoped errors', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('/dashboard/queues')) return Promise.resolve(json(qPage(['q1', 'q2'])));
      return Promise.resolve(
        json({ ok: true, jobs: [{ id: 'j1', state: 'waiting', tags: 'bad' }] })
      );
    }) as typeof fetch;

    const realStr = JSON.stringify;
    let calls = 0;
    JSON.stringify = ((...a: Parameters<typeof JSON.stringify>) => {
      calls += 1;
      return realStr(...a);
    }) as typeof JSON.stringify;
    try {
      const src = captureConnectionProfileTarget('p1')!;
      const rep = await scanJobs([src], { text: 'j1' }, new AbortController().signal);
      expect([rep.rows.length, calls]).toEqual([2, 0]);
      const badJob = { id: 'a', tags: 'bad' as unknown as string[] };
      expect(matchesJob(badJob, 'q', { text: 'a' })).toBe(true);
    } finally {
      JSON.stringify = realStr;
    }

    const stale = captureConnectionProfileTarget('p1')!;
    useConnectionStore.getState().setToken('changed');
    const rows: DiscoveryRow[] = [
      { source: stale, queue: 'q1', state: 'waiting', job: { id: 'j1' } },
      { source: stale, queue: 'q1', state: 'waiting', job: { id: 'j2' } },
    ];
    const { host } = renderAt('/', createElement(DiscoveryResults, { report: makeReport(rows) }));
    const inspectBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Inspect job j1"]'
    )!;
    act(() => inspectBtn.click());
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
  });
});
