import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, Fragment, type ReactElement, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { JobFull } from '../src/lib/bqTypes';
import { AddJob } from '../src/pages/control/AddJob';
import { BulkJobsCard } from '../src/pages/control/bulkAdd/BulkJobsCard';
import { BulkAddJobs, bulkDependencyError } from '../src/pages/control/BulkAddJobs';
import { JobsPro } from '../src/pages/control/JobsPro';
import { downloadJobsCsv } from '../src/pages/control/jobsPro/exportJobs';
import { ensureDom, settle } from './domSetup';

ensureDom();
const orig = {
  fetch: globalThis.fetch,
  confirm: window.confirm,
  FR: globalThis.FileReader,
  winFR: window.FileReader,
  createUrl: URL.createObjectURL,
  revokeUrl: URL.revokeObjectURL,
  click: window.HTMLAnchorElement.prototype.click,
};
const cleanups: Array<() => void> = [];
const json = (v: unknown, status = 200) => Response.json(v, { status });
const emptyQ = () =>
  Promise.resolve(json({ ok: true, queues: [], total: 0, limit: 500, offset: 0 }));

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

const renderAt = (entry: string | { pathname: string; state: unknown }, el: ReactElement) =>
  render(createElement(MemoryRouter, { initialEntries: [entry] }, el));

function fireChange(el: HTMLElement) {
  const k = Object.getOwnPropertyNames(el).find((n) => n.startsWith('__reactProps$'))!;
  (el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[k].onChange?.({
    target: el,
    currentTarget: el,
  });
}

function setVal(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set?.call(el, value);
    fireChange(el);
  });
}

const btn = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;

class MockFR {
  static all: MockFR[] = [];
  result: string | null = null;
  abortCount = 0;
  onabort: (() => void) | null = null;
  constructor() {
    MockFR.all.push(this);
  }
  readAsText() {}
  abort() {
    this.abortCount += 1;
    this.onabort?.();
  }
}

beforeEach(() => {
  MockFR.all = [];
  useConnectionStore.setState({ baseUrl: 'http://batch-f.test', token: 'tok', refreshMs: 60_000 });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  Object.assign(globalThis, { fetch: orig.fetch, FileReader: orig.FR });
  Object.assign(window, { confirm: orig.confirm, FileReader: orig.winFR });
  Object.assign(URL, { createObjectURL: orig.createUrl, revokeObjectURL: orig.revokeUrl });
  window.HTMLAnchorElement.prototype.click = orig.click;
  useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '', refreshMs: 3000 });
});

describe('Batch F — JobsPro, AddJob & BulkAddJobs', () => {
  test('BUG-1: prunes ghost selection, scopes indeterminate, Clear selection', async () => {
    let jobs: JobFull[] = [
      { id: 'job-1', name: 'alpha', queue: 'orders', state: 'delayed', createdAt: 1 },
      { id: 'job-2', name: 'beta', queue: 'orders', state: 'delayed', createdAt: 2 },
    ];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.endsWith('/queues/summary'))
        return Promise.resolve(json([{ name: 'orders', paused: false, counts: { delayed: 2 } }]));
      if (u.endsWith('/stats')) return Promise.resolve(json({ ok: false }, 503));
      return Promise.resolve(json({ ok: true, jobs }));
    }) as typeof fetch;

    const { host } = renderAt('/jobs?queue=orders', createElement(JobsPro));
    await settle(25);
    const cb = (l: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${l}"]`)!;
    act(() => {
      cb('Select job job-1').click();
      cb('Select job job-2').click();
    });
    expect(host.textContent).toContain('2 selected');

    const filter = host.querySelector<HTMLInputElement>('input[name="jobs-id-filter"]')!;
    setVal(filter, 'alpha');
    expect(host.textContent).toContain('1 of 2 selected match this filter');
    act(() => cb('Select job job-1').click());
    expect(cb('Select all jobs on page').indeterminate).toBe(false);
    expect(cb('Select all jobs on page').getAttribute('aria-checked')).toBe('false');

    act(() => btn(host, 'Clear selection').click());
    expect(host.textContent).not.toContain('Clear selection');

    setVal(filter, '');
    act(() => cb('Select job job-2').click());
    jobs = [jobs[0]!];
    act(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new window.Event('visibilitychange'));
    });
    await settle(25);
    expect(host.textContent).not.toContain('Clear selection');
  });

  test('BUG-2: downloadJobsCsv handles 0, invalid timestamps, negative duration', async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = ((b: Blob) => {
      blobs.push(b);
      return 'blob:csv';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = () => {};
    downloadJobsCsv('orders', 'all', [
      { id: 'j0', name: 'e', state: 'completed', createdAt: 0, startedAt: 0, completedAt: 250 },
      { id: 'jb', name: 'b', state: 'completed', createdAt: 1e20, startedAt: 500, completedAt: 1 },
    ] as JobFull[]);
    const lines = (await blobs[0]!.text()).split('\n');
    expect(lines[1]).toContain('1970-01-01T00:00:00.000Z,250');
    expect(lines[2]).toEndWith(',,');
  });

  test('BUG-3 & PERF-4: non-string job.name and AbortSignal on unmount', async () => {
    const sigs = new Map<string, AbortSignal | null | undefined>();
    let hang = false;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const u = String(input);
      if (hang) {
        if (u.endsWith('/queues/summary')) sigs.set('summary', init?.signal);
        if (u.endsWith('/stats')) sigs.set('stats', init?.signal);
        if (u.includes('/jobs/list')) sigs.set('jobs', init?.signal);
        return new Promise<Response>(() => {});
      }
      if (u.endsWith('/queues/summary')) return Promise.resolve(json([{ name: 'orders' }]));
      if (u.endsWith('/stats')) return Promise.resolve(json({ ok: false }, 503));
      const badJob = { id: 'job-num', name: 42, queue: 'orders', state: 'waiting' };
      return Promise.resolve(json({ ok: true, jobs: [badJob] }));
    }) as typeof fetch;

    const r1 = renderAt('/jobs?queue=orders', createElement(JobsPro));
    await settle(25);
    setVal(r1.host.querySelector<HTMLInputElement>('input[name="jobs-id-filter"]')!, 'zzz');
    expect(r1.host.textContent).toContain('No jobs on this page match');
    r1.unmount();

    hang = true;
    const r2 = renderAt('/jobs?queue=orders', createElement(JobsPro));
    await settle(5);
    r2.unmount();
    const aborted = ['summary', 'stats', 'jobs'].map((k) => sigs.get(k)?.aborted);
    expect(aborted).toEqual([true, true, true]);
  });

  test('BUG-4: AddJob resets on same-route nav and restores on Back', async () => {
    globalThis.fetch = emptyQ as typeof fetch;
    let nav!: ReturnType<typeof useNavigate>;
    function Screen() {
      const navigate = useNavigate();
      useLayoutEffect(() => {
        nav = navigate;
      });
      return createElement(Fragment, null, createElement(AddJob));
    }
    const clone = { queue: 'emails', name: 'c', dataText: '{}', options: {} };
    const { host } = renderAt({ pathname: '/jobs/add', state: { clone } }, createElement(Screen));
    await settle(10);
    const q = () => host.querySelector<HTMLInputElement>('[name="target-queue"]')?.value;
    expect(q()).toBe('emails');
    act(() => nav('/jobs/add'));
    await settle(10);
    expect(host.textContent).not.toContain('Pre-filled');
    expect(q()).toBe('');
    act(() => nav(-1));
    await settle(10);
    expect(host.textContent).toContain('Pre-filled');
    expect(q()).toBe('emails');
  });

  test('BUG-5: FileReader validates first, disables Import, cancels on scope', async () => {
    Object.assign(globalThis, { FileReader: MockFR });
    Object.assign(window, { FileReader: MockFR });
    let ok = true;
    window.confirm = () => ok;
    globalThis.fetch = emptyQ as typeof fetch;

    const { host } = render(createElement(BulkAddJobs));
    await settle(10);
    setVal(host.querySelector<HTMLTextAreaElement>('[name="jobs-json"]')!, '[{"data":{"x":1}}]');
    const input = host.querySelector<HTMLInputElement>('[name="jobs-file"]')!;
    const pick = (name: string, size: number) => {
      Object.defineProperty(input, 'files', { configurable: true, value: [{ name, size }] });
      act(() => fireChange(input));
    };
    pick('a.json', 10);
    const readerA = MockFR.all[0]!;
    expect(btn(host, 'Import').disabled).toBe(true);
    pick('huge.json', 65 * 1024 * 1024);
    ok = false;
    pick('b.json', 10);
    expect(readerA.abortCount).toBe(0);
    act(() => useConnectionStore.setState({ baseUrl: 'http://other.test' }));
    await settle(5);
    expect(readerA.abortCount).toBe(1);
  });

  test('BUG-6 & PERF-2: defaults error, raw hint, cycle node, cached data bytes', async () => {
    globalThis.fetch = emptyQ as typeof fetch;
    expect(
      bulkDependencyError([
        { data: {}, jobId: 'A', dependsOn: ['B'] },
        { data: {}, jobId: 'B', dependsOn: ['C'] },
        { data: {}, jobId: 'C', dependsOn: ['B'] },
      ])
    ).toContain('"B"');

    const rawCard = render(
      createElement(BulkJobsCard, {
        values: {
          queue: 'q',
          text: '{}',
          mode: 'raw',
          priority: '',
          maxAttempts: '',
          backoff: '',
          timeout: '',
        },
        setValue: () => {},
        parsedCount: 1,
        parseError: null,
        validation: { ok: false, msg: 'Job 1: data exceeds 10 MiB' },
        onFile: () => {},
        onBeforeTextChange: () => {},
      })
    );
    expect(rawCard.host.textContent).not.toContain('switch to');

    const { host } = render(createElement(BulkAddJobs));
    await settle(10);
    const prio = host.querySelector<HTMLInputElement>('[name="default-priority"]')!;
    setVal(prio, '1.5');
    expect(host.textContent).toContain('Default priority must be a whole, safe integer');
    expect(host.textContent).not.toContain('switch to');

    setVal(host.querySelector<HTMLTextAreaElement>('[name="jobs-json"]')!, '[{"data":{"m":"k"}}]');
    setVal(prio, '5');
    const realStr = JSON.stringify;
    let payloadStrs = 0;
    JSON.stringify = ((v: unknown, ...r: unknown[]) => {
      if (v && typeof v === 'object' && 'm' in (v as Record<string, unknown>)) payloadStrs += 1;
      return realStr(v, ...(r as [never, never]));
    }) as typeof JSON.stringify;
    try {
      setVal(prio, '6');
      setVal(prio, '7');
      expect(payloadStrs).toBe(0);
    } finally {
      JSON.stringify = realStr;
    }
  });
});
