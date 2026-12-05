import { afterEach, beforeEach, expect, test } from 'bun:test';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { JobInspector } from '../src/pages/control/JobInspector';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

beforeEach(() => {
  useConnectionStore.setState({ baseUrl: 'http://strict.test', token: '', agentToken: '' });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '' });
});

test('a deep link still loads the job when StrictMode remounts the inspector', async () => {
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const reply = url.endsWith('/logs')
      ? { ok: true, data: { logs: [], count: 0 } }
      : url.endsWith('/jobs/job-strict')
        ? {
            ok: true,
            job: { id: 'job-strict', queue: 'orders', state: 'completed', name: 'checkout' },
          }
        : { ok: false, error: 'unexpected' };
    return new Promise<Response>((resolve, reject) => {
      // Mirror the browser: an aborted request never resolves successfully.
      init?.signal?.addEventListener('abort', () =>
        reject(new DOMException('aborted', 'AbortError'))
      );
      queueMicrotask(() => {
        if (!init?.signal?.aborted) resolve(Response.json(reply));
      });
    });
  }) as typeof fetch;

  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() =>
    root.render(
      createElement(
        StrictMode,
        null,
        createElement(
          MemoryRouter,
          { initialEntries: ['/job?id=job-strict'] },
          createElement(JobInspector)
        )
      )
    )
  );
  await settle(30);
  expect(host.textContent).not.toContain('Loading job…');
  expect(host.textContent).toContain('checkout');
});
