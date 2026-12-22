import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { BrokerOffline, canStartHere } from '../src/components/ui/BrokerOffline';
import { ErrorState, isUnreachableError } from '../src/components/ui/feedback';
import type { ServerStatus } from '../src/lib/bqTypes';
import { setReadOnlyDashboardForTests } from '../src/lib/governance';
import { ensureDom } from './domSetup';

ensureDom();
const undo: Array<() => void> = [];
afterEach(() => {
  for (const fn of undo.splice(0).reverse()) fn();
});

function render(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  undo.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(createElement(MemoryRouter, null, element)));
  return host;
}

const settle = () => act(async () => void (await Bun.sleep(20)));
const button = (host: Element, label: string) =>
  [...host.querySelectorAll('button')].find((entry) => entry.textContent?.includes(label));

function serverStatus(patch: Partial<ServerStatus> = {}): ServerStatus {
  return {
    managementMode: 'managed',
    status: 'stopped',
    generation: 0,
    pid: null,
    startedAt: null,
    exitCode: null,
    healthy: false,
    config: { command: 'builtin', httpPort: 6790, tcpPort: 6789, dataPath: 'x.db', extraEnv: {} },
    ...patch,
  };
}

/** Control agent double: `start` answers and the server is healthy from the next status on. */
function stubAgent(
  initial: ServerStatus | null,
  onStart: () => ServerStatus = () => serverStatus()
) {
  const previous = globalThis.fetch;
  const calls: string[] = [];
  let current = initial;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    calls.push(path);
    if (!current) return new Response('no agent', { status: 502 });
    if (path.endsWith('/control/start')) current = onStart();
    return Response.json({ ok: true, ...current });
  }) as typeof fetch;
  undo.push(() => (globalThis.fetch = previous));
  return calls;
}

const PROXY_DOWN = 'bunqueue unreachable at http://127.0.0.1:6790 (connection refused)';

describe('ErrorState when Bunqueue does not answer', () => {
  test('recognises the dashboard proxy 502 message', () => {
    expect(isUnreachableError(new Error(PROXY_DOWN))).toBe(true);
    expect(
      isUnreachableError(new Error('bunqueue unreachable at http://q:6790 (host not found)'))
    ).toBe(true);
    expect(isUnreachableError(new Error('Queue not found'))).toBe(false);
  });

  test('starts the bundled Bunqueue with one click, then loads the page', async () => {
    const calls = stubAgent(serverStatus(), () =>
      serverStatus({ status: 'running', healthy: true })
    );
    let retries = 0;
    const host = render(
      createElement(BrokerOffline, { message: PROXY_DOWN, onRetry: () => (retries += 1) })
    );
    await settle();
    expect(host.textContent).toContain('Bunqueue is not running');
    expect(host.textContent).toContain(PROXY_DOWN);
    act(() => button(host, 'Start Bunqueue')!.click());
    await settle();
    expect(calls.filter((path) => path.endsWith('/control/start'))).toHaveLength(1);
    expect(retries).toBe(1);
  });

  test('a failed start says why and links to the log', async () => {
    stubAgent(serverStatus(), () => serverStatus({ status: 'stopped', exitCode: 1 }));
    const host = render(createElement(BrokerOffline, { message: PROXY_DOWN }));
    await settle();
    act(() => button(host, 'Start Bunqueue')!.click());
    await settle();
    expect(host.textContent).toContain('Bunqueue stopped while starting.');
    expect(host.querySelector('a[href="/server"]')).not.toBeNull();
    expect(button(host, 'Start Bunqueue')!.disabled).toBe(false);
  });

  test('offers only the address when this dashboard cannot start that server', async () => {
    const offers = (message: string, patch: Partial<ServerStatus> = {}) =>
      canStartHere(message, serverStatus(patch));
    expect(offers(PROXY_DOWN)).toBe(true);
    expect(offers('bunqueue unreachable at http://localhost:6790 (timed out)')).toBe(true);
    expect(offers('bunqueue unreachable at http://queue:6790 (host not found)')).toBe(false);
    expect(offers('bunqueue unreachable at http://127.0.0.1:7000 (timed out)')).toBe(false);
    expect(offers('Failed to fetch')).toBe(false);
    expect(offers(PROXY_DOWN, { managementMode: 'external' })).toBe(false);
    expect(offers(PROXY_DOWN, { status: 'running' })).toBe(false);
    expect(canStartHere(PROXY_DOWN, null)).toBe(false);

    stubAgent(null);
    const host = render(createElement(BrokerOffline, { message: PROXY_DOWN, onRetry: () => {} }));
    await settle();
    expect(host.textContent).toContain("Can't reach Bunqueue");
    expect(button(host, 'Start Bunqueue')).toBeUndefined();
    expect(button(host, 'Retry')).toBeDefined();
    expect(host.querySelector('a[href="/settings"]')).not.toBeNull();
  });

  test('a read-only dashboard never offers to start a server', async () => {
    setReadOnlyDashboardForTests(true);
    undo.push(() => setReadOnlyDashboardForTests(null));
    stubAgent(serverStatus());
    const host = render(createElement(BrokerOffline, { message: PROXY_DOWN }));
    await settle();
    expect(button(host, 'Start Bunqueue')).toBeUndefined();
  });

  test('every page error goes through that screen', async () => {
    stubAgent(serverStatus());
    const host = render(createElement(ErrorState, { error: new Error(PROXY_DOWN) }));
    for (let i = 0; i < 20 && !button(host, 'Start Bunqueue'); i++) await settle();
    expect(button(host, 'Start Bunqueue')).toBeDefined();
    expect(host.textContent).not.toContain('Something went wrong');
  });

  test('keeps the generic title for every other error', () => {
    const host = render(createElement(ErrorState, { error: new Error('Bad input') }));
    expect(host.textContent).toContain('Something went wrong');
    expect(host.querySelectorAll('a')).toHaveLength(0);
  });
});
