import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, Fragment, type ReactElement, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { bq } from '../src/lib/bq';
import type { JobFull } from '../src/lib/bqTypes';
import { JobActionsPanel, parseJobActionNumber } from '../src/pages/control/job/JobActionsPanel';
import { JobChildren } from '../src/pages/control/job/JobChildren';
import { JobDataEditor } from '../src/pages/control/job/JobDataEditor';
import { JobLogsView } from '../src/pages/control/job/JobLogsView';
import { JobInspector } from '../src/pages/control/JobInspector';
import { JobInspectorContent } from '../src/pages/control/jobInspector/JobInspectorContent';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];
const json = (v: unknown, status = 200) =>
  Response.json(v, { status, headers: { 'content-type': 'application/json' } });

function render(el: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let active = true;
  const unmount = () => {
    if (!active) return;
    active = false;
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(el));
  return { host, root, unmount };
}

function setControl(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const key = Object.getOwnPropertyNames(el).find((n) => n.startsWith('__reactProps$'))!;
  const proto =
    el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
    (el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[key].onChange?.({
      target: el,
      currentTarget: el,
    });
  });
}

beforeEach(() => {
  useConnectionStore.setState({ baseUrl: 'http://insp.test', token: '', agentToken: '' });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '' });
});

describe('Batch F — JobInspector & serverApi fixes', () => {
  test('BUG-7: trims whitespace params and avoids double-fetch on job-a -> fast-error transition', async () => {
    let calls = 0;
    const requested: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      calls += 1;
      requested.push(url);
      if (url.endsWith('/logs'))
        return Promise.resolve(json({ ok: true, data: { logs: [], count: 0 } }));
      if (url.endsWith('/jobs/job-a'))
        return Promise.resolve(
          json({ ok: true, job: { id: 'job-a', queue: 'q', state: 'waiting' } })
        );
      if (url.endsWith('/jobs/job-b'))
        return Promise.resolve(json({ ok: false, error: 'down' }, 503));
      return Promise.resolve(json({ ok: false }, 500));
    }) as typeof fetch;

    const blank = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/job?id=%20%20%20'] },
        createElement(JobInspector)
      )
    );
    await settle(15);
    expect(calls).toBe(0);
    expect(blank.host.querySelector<HTMLInputElement>('input[aria-label="Job ID"]')?.value).toBe(
      ''
    );
    blank.unmount();

    let nav!: ReturnType<typeof useNavigate>;
    function Screen() {
      const navigate = useNavigate();
      useLayoutEffect(() => {
        nav = navigate;
      });
      return createElement(Fragment, null, createElement(JobInspector));
    }
    const view = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/job?id=%20job-a%20'] },
        createElement(Screen)
      )
    );
    await settle(25);
    expect(requested.filter((u) => u.endsWith('/jobs/job-a'))).toHaveLength(1);
    expect(view.host.textContent).toContain('job-a');

    act(() => nav('/job?id=job-b'));
    await settle(25);
    expect(requested.filter((u) => u.endsWith('/jobs/job-b'))).toHaveLength(1);
    expect(view.host.textContent).toContain('down');
  });

  test('BUG-8: JobChildren collapses on connection switch and exposes Refresh and Retry', async () => {
    let calls = 0;
    let fail = false;
    globalThis.fetch = (() => {
      calls += 1;
      if (fail) return Promise.resolve(json({ ok: false, error: 'boom' }, 502));
      return Promise.resolve(json({ ok: true, data: { values: { c1: calls } } }));
    }) as typeof fetch;

    const { host } = render(createElement(JobChildren, { jobId: 'p1' }));
    const btn = (label: string) =>
      [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

    act(() => btn('Show')!.click());
    await settle(15);
    expect(host.textContent).toContain('"c1": 1');
    expect(btn('Refresh')).toBeDefined();
    act(() => btn('Refresh')!.click());
    await settle(15);
    expect(host.textContent).toContain('"c1": 2');

    act(() => useConnectionStore.setState({ baseUrl: 'http://insp-b.test' }));
    await settle(10);
    expect(btn('Show')).toBeDefined();
    expect(host.textContent).not.toContain('No child values available');
    expect(calls).toBe(2);

    fail = true;
    act(() => btn('Show')!.click());
    await settle(15);
    expect(host.textContent).toContain('boom');
    expect(btn('Retry')).toBeDefined();
    fail = false;
    act(() => btn('Retry')!.click());
    await settle(15);
    expect(host.textContent).toContain('"c1": 4');
  });

  test('BUG-9: JobDataEditor locks while busy and rejects flow metadata & >10 MiB; bq.updateJobData enforces both', async () => {
    const busyView = render(
      createElement(JobDataEditor, { data: { a: 1 }, busy: true, editable: true, onSave: () => {} })
    );
    expect(busyView.host.querySelector('textarea')!.readOnly).toBe(true);
    busyView.unmount();

    const saved: unknown[] = [];
    const editor = render(
      createElement(JobDataEditor, {
        data: { a: 1 },
        busy: false,
        editable: true,
        onSave: (v) => saved.push(v),
      })
    );
    const area = editor.host.querySelector('textarea')!;
    const saveBtn = [...editor.host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Save data')
    )!;
    setControl(area, '{"__parentId":"p1","ok":true}');
    act(() => saveBtn.click());
    expect(saved).toHaveLength(0);
    expect(editor.host.textContent).toContain('flow metadata');

    setControl(area, `{"big":"${'x'.repeat(10 * 1024 * 1024 + 1)}"}`);
    act(() => saveBtn.click());
    expect(saved).toHaveLength(0);
    expect(editor.host.textContent).toContain('10 MiB');

    let fetches = 0;
    globalThis.fetch = (() => {
      fetches += 1;
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    await expect(bq.updateJobData('j1', { __parentId: 'p1' })).rejects.toThrow('flow metadata');
    await expect(
      bq.updateJobData('j1', { toJSON: () => ({ __childrenIds: ['c1'] }) })
    ).rejects.toThrow('flow metadata');
    await expect(bq.updateJobData('j1', { s: 'x'.repeat(10 * 1024 * 1024) })).rejects.toThrow(
      '10 MiB'
    );
    expect(fetches).toBe(0);
    await expect(bq.updateJobData('j1', { ok: 1 })).resolves.toEqual({ ok: true });
    expect(fetches).toBe(1);
  });

  test('BUG-10: parseJobActionNumber & PriorityAction enforce grouped priority bounds [0, 2097151]', () => {
    expect(parseJobActionNumber('0', 'priority', true)).toEqual({ ok: true, value: 0 });
    expect(parseJobActionNumber('2097151', 'priority', true)).toEqual({
      ok: true,
      value: 2_097_151,
    });
    expect(parseJobActionNumber('-1', 'priority', true).ok).toBe(false);
    expect(parseJobActionNumber('2097152', 'priority', true).ok).toBe(false);

    const { host } = render(
      createElement(JobActionsPanel, {
        job: { id: 'g1', queue: 'q', state: 'waiting', groupId: 'tenant-1' } as JobFull,
        busy: false,
        act: () => {},
      })
    );
    const input = host.querySelector<HTMLInputElement>('input[name="job-priority"]')!;
    expect(input.min).toBe('0');
    expect(input.max).toBe('2097151');
    setControl(input, '-1');
    expect(host.textContent).toContain('0 and 2097151');
    setControl(input, '2097151');
    const setBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Set'
    )!;
    expect(setBtn.disabled).toBe(false);
  });

  test('PERF-5: JobInspectorContent is React.memo and JobLogsView memoizes formatted log lines', () => {
    expect((JobInspectorContent as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo')
    );
    const logs = [{ step: 1, tag: 'log-memo-marker' }];
    const baseProps = {
      logs,
      count: 1,
      loading: false,
      busy: false,
      error: null,
      message: '',
      level: 'info' as const,
      draftRevision: { current: 0 },
      setMessage: () => {},
      setLevel: () => {},
      load: () => {},
      clear: () => {},
      add: () => {},
    };
    const { root } = render(createElement(JobLogsView, baseProps));
    const realStringify = JSON.stringify;
    let calls = 0;
    JSON.stringify = ((v: unknown, ...rest: unknown[]) => {
      if (v && typeof v === 'object' && 'tag' in (v as Record<string, unknown>)) calls += 1;
      return realStringify(v, ...(rest as [never, never]));
    }) as typeof JSON.stringify;
    try {
      act(() => root.render(createElement(JobLogsView, { ...baseProps, message: 'typing...' })));
      expect(calls).toBe(0);
    } finally {
      JSON.stringify = realStringify;
    }
  });
});
