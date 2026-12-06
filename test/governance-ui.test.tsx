import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { READ_ONLY_META_NAME } from '../shared/governancePolicy';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { toast, useToastStore } from '../src/components/dashboard/stores/toastStore';
import { ReadOnlyBanner, ReadOnlyChip } from '../src/components/layout/ReadOnlyNotice';
import { BqError, call } from '../src/lib/bq/transport';
import {
  confirmAction,
  isReadOnlyDashboard,
  markReadOnlyFromServer,
  notifyReadOnly,
  READ_ONLY_ERROR,
  setReadOnlyDashboardForTests,
} from '../src/lib/governance';
import { ensureDom } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const realConfirm = window.confirm;
// Every test file shares one process: restore the exact connection this file found.
const initialConnection = useConnectionStore.getState();
const cleanups: Array<() => void> = [];

function mount(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(element));
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  return host;
}

function setMeta(content: string | null) {
  document.querySelector(`meta[name="${READ_ONLY_META_NAME}"]`)?.remove();
  if (content === null) return;
  const meta = document.createElement('meta');
  meta.setAttribute('name', READ_ONLY_META_NAME);
  meta.setAttribute('content', content);
  document.head.append(meta);
}

beforeEach(() => {
  useConnectionStore.setState({ baseUrl: 'http://gov.test', token: '' });
  useToastStore.setState({ toasts: [] });
  setReadOnlyDashboardForTests(null);
  setMeta(null);
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  window.confirm = realConfirm;
  setReadOnlyDashboardForTests(null);
  setMeta(null);
  useConnectionStore.setState({
    baseUrl: initialConnection.baseUrl,
    agentBaseUrl: initialConnection.agentBaseUrl,
    token: initialConnection.token,
  });
});

describe('read-only detection in the browser', () => {
  test('follows the meta tag the dashboard server injects', () => {
    expect(isReadOnlyDashboard()).toBe(false);
    setMeta('true');
    expect(isReadOnlyDashboard()).toBe(true);
    setMeta('false');
    expect(isReadOnlyDashboard()).toBe(false);
  });

  test('a 403 read-only answer marks only the server that sent it', () => {
    markReadOnlyFromServer('http://gov.test');
    expect(isReadOnlyDashboard()).toBe(true);
    expect(isReadOnlyDashboard('http://gov.test')).toBe(true);
    expect(isReadOnlyDashboard('http://other.test')).toBe(false);
    useConnectionStore.setState({ baseUrl: 'http://other.test' });
    expect(isReadOnlyDashboard()).toBe(false);
  });

  test('confirmAction refuses up front in read-only mode and toasts once per burst', () => {
    let prompted = 0;
    window.confirm = () => {
      prompted += 1;
      return true;
    };
    expect(confirmAction('Pause queue orders?')).toBe(true);
    expect(prompted).toBe(1);

    setReadOnlyDashboardForTests(true);
    expect(confirmAction('Pause queue orders?')).toBe(false);
    expect(confirmAction('Pause queue orders?')).toBe(false);
    expect(prompted).toBe(1);
    const toasts = useToastStore.getState().toasts;
    expect(toasts.length).toBeLessThanOrEqual(1);
    notifyReadOnly(Date.now() + 10_000);
    expect(useToastStore.getState().toasts.at(-1)).toMatchObject({
      level: 'info',
      title: 'Read-only mode',
      detail: READ_ONLY_ERROR,
    });
  });
});

test('a read-only refusal surfaces as a notice, not an error', () => {
  toast.error('Paused failed', READ_ONLY_ERROR);
  toast.error('Paused failed', 'Queue not found');
  expect(useToastStore.getState().toasts.map(({ level, title }) => [level, title])).toEqual([
    ['info', 'Read-only mode'],
    ['error', 'Paused failed'],
  ]);
});

describe('transport in read-only mode', () => {
  test('fails a change before any request leaves the browser', async () => {
    let requests = 0;
    globalThis.fetch = (() => {
      requests += 1;
      return Promise.resolve(Response.json({ ok: true }));
    }) as unknown as typeof fetch;
    setReadOnlyDashboardForTests(true);

    const refused = call('http://gov.test', '/queues/orders/pause', {}, { method: 'POST' });
    await expect(refused).rejects.toBeInstanceOf(BqError);
    await expect(refused).rejects.toMatchObject({ status: 403, message: READ_ONLY_ERROR });
    expect(requests).toBe(0);

    await call('http://gov.test', '/queues', {});
    await call('http://gov.test', '/jobs/j1/wait', {}, { method: 'POST' });
    expect(requests).toBe(2);
  });

  test('learns the mode from the first refusal and blocks the next change locally', async () => {
    let requests = 0;
    globalThis.fetch = (() => {
      requests += 1;
      return Promise.resolve(
        Response.json({ ok: false, error: READ_ONLY_ERROR, readOnly: true }, { status: 403 })
      );
    }) as unknown as typeof fetch;

    await expect(
      call('http://gov.test', '/queues/orders/pause', {}, { method: 'POST' })
    ).rejects.toMatchObject({ status: 403, message: READ_ONLY_ERROR });
    expect(isReadOnlyDashboard('http://gov.test')).toBe(true);
    await expect(
      call('http://gov.test', '/queues/orders/resume', {}, { method: 'POST' })
    ).rejects.toMatchObject({ status: 403 });
    expect(requests).toBe(1);
  });
});

describe('read-only notice', () => {
  test('banner and chip appear when a server reports the mode', () => {
    const host = mount(
      createElement('div', null, createElement(ReadOnlyBanner), createElement(ReadOnlyChip))
    );
    expect(host.textContent).toBe('');
    act(() => markReadOnlyFromServer('http://gov.test'));
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Read-only');
    expect(host.textContent).toContain('read-only');
    act(() => useConnectionStore.setState({ baseUrl: 'http://other.test' }));
    expect(host.textContent).toBe('');
  });
});
