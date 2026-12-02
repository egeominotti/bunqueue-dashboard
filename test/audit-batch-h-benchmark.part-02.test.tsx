import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { Benchmark } from '../src/pages/control/Benchmark';
import { ensureDom, settle } from './domSetup';

ensureDom();

const realFetch = globalThis.fetch;
const realConfirm = window.confirm;
const mounted = new Set<() => void>();

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'content-type': 'application/json' } });

const benchmarkCounts = (over: Record<string, number> = {}) => ({
  waiting: 0,
  prioritized: 0,
  delayed: 0,
  active: 0,
  paused: 0,
  'waiting-children': 0,
  completed: 0,
  failed: 0,
  ...over,
});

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
    token: 'tok-a',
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
    refreshMs: 3000,
  });
});

describe('Batch H — Benchmark connection reset and signal forwarding', () => {
  test('BUG #1 & #10: idle connection/token change clears runTarget, counts poller forwards signal, same-server rerun warns', async () => {
    const prompts: string[] = [];
    const requests: Array<{ url: string; auth: string | null; signal?: AbortSignal }> = [];
    let countReply = benchmarkCounts();
    let allowConfirm = true;
    window.confirm = (msg?: string) => {
      prompts.push(String(msg));
      return allowConfirm;
    };
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({
        url,
        auth: new Headers(init?.headers).get('authorization'),
        signal: init?.signal ?? undefined,
      });
      if (url.endsWith('/dashboard')) return Promise.resolve(json({ ok: true }));
      if (url.endsWith('/counts')) return Promise.resolve(json({ ok: true, counts: countReply }));
      if (url.endsWith('/jobs/bulk')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { jobs?: unknown[] };
        const n = body.jobs?.length ?? 0;
        return Promise.resolve(
          json({ ok: true, ids: Array.from({ length: n }, (_, i) => `id-${Date.now()}-${i}`) })
        );
      }
      if (url.endsWith('/clean')) return Promise.resolve(json({ ok: true, count: 0 }));
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    const view = render(createElement(Benchmark));
    await settle(30);

    const setVal = (el: HTMLInputElement, val: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )!.set!;
      act(() => {
        setter.call(el, val);
        el.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    };
    setVal(view.host.querySelector<HTMLInputElement>('[name="benchmark-workers"]')!, '0');
    setVal(view.host.querySelector<HTMLInputElement>('[name="benchmark-total"]')!, '10');

    act(() => buttonByText(view.host, 'Run benchmark').click());
    await settle(60);
    expect(view.host.textContent).toContain('Pinned to the current or last benchmark run');

    countReply = benchmarkCounts({ waiting: 7 });
    await settle(1100);
    prompts.length = 0;
    allowConfirm = false;
    act(() => buttonByText(view.host, 'Run benchmark').click());
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('already holds 7 job(s)');

    requests.length = 0;
    act(() => {
      useConnectionStore.setState({
        activeProfileId: 'profile-b',
        baseUrl: 'http://server-b.test',
        token: 'tok-b',
      });
    });
    await settle(30);
    expect(view.host.textContent).not.toContain('Pinned to the current or last benchmark run');
    expect(
      requests.some((r) => r.url.startsWith('http://server-b.test/') && r.auth === 'Bearer tok-b')
    ).toBe(true);
    expect(requests.some((r) => r.url.startsWith('http://server-a.test/'))).toBe(false);

    allowConfirm = true;
    prompts.length = 0;
    act(() => buttonByText(view.host, 'Clean queue').click());
    await settle(40);
    expect(prompts[0]).toContain('http://server-b.test');

    let pendingCountSignal: AbortSignal | undefined;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/counts')) {
        pendingCountSignal = init?.signal ?? undefined;
        return new Promise<Response>(() => {});
      }
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;
    const view2 = render(createElement(Benchmark));
    await settle(20);
    expect(pendingCountSignal?.aborted).toBe(false);
    view2.unmount();
    expect(pendingCountSignal?.aborted).toBe(true);
  });
});
