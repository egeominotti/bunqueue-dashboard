import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { Benchmark } from '../src/pages/control/Benchmark';
import { ensureDom, settle } from './domSetup';

ensureDom();

const realFetch = globalThis.fetch;
const realConfirm = window.confirm;

const json = (value: unknown) =>
  Response.json(value, { headers: { 'content-type': 'application/json' } });

const counts = (waiting: number) => ({
  waiting,
  prioritized: 0,
  delayed: 0,
  active: 0,
  paused: 0,
  'waiting-children': 0,
  completed: 0,
  failed: 0,
});

function button(host: ParentNode, text: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  if (!found) throw new Error(`Missing button containing "${text}"`);
  return found;
}

function setInput(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

afterEach(() => {
  globalThis.fetch = realFetch;
  window.confirm = realConfirm;
  useConnectionStore.setState({ activeProfileId: 'default', baseUrl: '/api', token: '' });
});

describe('benchmark banners', () => {
  test('a verified clean clears the refused preflight, and a new run clears the clean receipt', async () => {
    useConnectionStore.setState({
      activeProfileId: 'profile-a',
      baseUrl: 'http://server-a.test',
      token: '',
      refreshMs: 60_000,
    });
    let waiting = 5;
    window.confirm = () => true;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/counts'))
        return Promise.resolve(json({ ok: true, counts: counts(waiting) }));
      if (url.endsWith('/clean')) {
        waiting = 0;
        return Promise.resolve(json({ ok: true, count: 5 }));
      }
      if (url.endsWith('/jobs/bulk')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { jobs?: unknown[] };
        const ids = Array.from({ length: body.jobs?.length ?? 0 }, (_, i) => `id-${i}`);
        return Promise.resolve(json({ ok: true, ids }));
      }
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => root.render(createElement(Benchmark)));
      await settle(30);
      setInput(host.querySelector<HTMLInputElement>('[name="benchmark-workers"]')!, '0');
      setInput(host.querySelector<HTMLInputElement>('[name="benchmark-total"]')!, '10');

      act(() => button(host, 'Run benchmark').click());
      await settle(60);
      expect(host.textContent).toContain('is not empty');

      act(() => button(host, 'Clean queue').click());
      await settle(80);
      expect(host.textContent).toContain('Cleaned — 0 jobs remain');
      expect(host.textContent).not.toContain('is not empty');

      act(() => button(host, 'Run benchmark').click());
      await settle(120);
      expect(host.textContent).not.toContain('Cleaned — 0 jobs remain');
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
});
