import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { AlertEngine } from '../src/components/AlertEngine';
import { AuthGate } from '../src/components/AuthGate';
import { CommandPalette } from '../src/components/CommandPalette';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { useGlobalModalStore } from '../src/components/dashboard/stores/globalModalStore';
import { S3_STORAGE_KEY, useS3Store } from '../src/components/dashboard/stores/s3Store';
import { ConnectionBadge } from '../src/components/layout/ConnectionBadge';
import { SidebarFooter } from '../src/components/layout/SidebarFooter';
import { Topbar } from '../src/components/layout/Topbar';
import { AreaChart } from '../src/components/ui/AreaChart';
import { Pagination } from '../src/components/ui/Pagination';
import { Toaster } from '../src/components/ui/Toaster';
import { ensureDom, settle } from './domSetup';

ensureDom();
const cleanups: Array<() => void> = [];
const realFetch = globalThis.fetch;
let restoreRaf: (() => void) | null = null;

function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(element));
  return { host, root };
}

const dispatchAuth = (detail: { scope?: 'server' | 'agent'; auth?: string; target?: string }) =>
  act(() => void window.dispatchEvent(new window.CustomEvent('auth:required', { detail })));

const click = (el: Element | null) =>
  act(() => void el?.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));

const setVal = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
      input,
      value
    );
    input.dispatchEvent(new window.InputEvent('input', { bubbles: true, data: value }));
  });

beforeEach(() => {
  ensureDom();
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) =>
    setTimeout(() => cb(performance.now()), 0) as unknown as number;
  globalThis.cancelAnimationFrame = (id: number) => clearTimeout(id);
  restoreRaf = () => {
    if (prevRaf) globalThis.requestAnimationFrame = prevRaf;
    else Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
    if (prevCancel) globalThis.cancelAnimationFrame = prevCancel;
    else Reflect.deleteProperty(globalThis, 'cancelAnimationFrame');
  };
  useGlobalModalStore.getState().reset();
  useConnectionStore.setState({
    baseUrl: 'https://server.test/api',
    agentBaseUrl: 'http://agent-a.test:6800',
    token: '',
    agentToken: '',
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  restoreRaf?.();
  globalThis.fetch = realFetch;
  useGlobalModalStore.getState().reset();
  useConnectionStore.setState({
    baseUrl: '/api',
    agentBaseUrl: 'http://localhost:6800',
    token: '',
    agentToken: '',
  });
  useS3Store.setState({
    endpoint: '',
    region: 'us-east-1',
    bucket: '',
    accessKeyId: '',
    secretAccessKey: '',
    sessionToken: '',
    schedule: 'disabled',
    pathPrefix: '',
    virtualHostedStyle: 'auto',
    retention: 7,
  });
  localStorage.removeItem(S3_STORAGE_KEY);
});

describe('CommandPalette focus trap, shortcut modifiers & IME guard', () => {
  test('ignores Shift/Alt Cmd-K, traps Tab/Shift+Tab on input, ignores composing Enter', async () => {
    let currentPath = '/';
    const PathSpy = () => {
      currentPath = useLocation().pathname;
      return null;
    };
    const { host } = mount(
      createElement(
        MemoryRouter,
        { initialEntries: ['/'] },
        createElement(PathSpy),
        createElement(CommandPalette)
      )
    );
    const key = (target: EventTarget, init: KeyboardEventInit) => {
      const ev = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      act(() => void target.dispatchEvent(ev));
      return ev;
    };
    key(window, { key: 'k', metaKey: true, shiftKey: true });
    key(window, { key: 'k', ctrlKey: true, altKey: true });
    expect(Boolean(host.querySelector('[role="dialog"]'))).toBe(false);

    key(window, { key: 'k', metaKey: true });
    await settle(5);
    const input = host.querySelector<HTMLInputElement>(
      'input[role="combobox"]'
    ) as HTMLInputElement;
    input.focus();

    for (const shiftKey of [false, true]) {
      const ev = key(document, { key: 'Tab', shiftKey });
      expect(ev.defaultPrevented).toBe(true);
      expect(document.activeElement === input).toBe(true);
    }
    key(input, { key: 'ArrowDown' });
    key(input, { key: 'Enter', isComposing: true });
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    expect(currentPath).toBe('/');
  });
});

describe('AuthGate queueing, challenge target, auto-dismiss & /settings suppression', () => {
  test('queues concurrent other-scope 401 without wiping draft, presents it on unlock', () => {
    const { host } = mount(createElement(MemoryRouter, {}, createElement(AuthGate)));
    dispatchAuth({ scope: 'server', target: 'https://server.test/api' });
    setVal(
      host.querySelector<HTMLInputElement>('input[aria-label="Bearer token"]') as HTMLInputElement,
      'server-secret'
    );
    dispatchAuth({ scope: 'agent', target: 'http://agent-a.test:6800' });
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Bearer token"]')?.value).toBe(
      'server-secret'
    );
    expect(Boolean(host.querySelector('input[aria-label="Agent token"]'))).toBe(false);

    click(host.querySelector('button[type="submit"]'));
    expect(useConnectionStore.getState()).toMatchObject({ token: 'server-secret', agentToken: '' });
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Agent token"]')?.value).toBe('');
    expect(host.textContent).toContain('http://agent-a.test:6800');
  });

  test('auto-dismisses on connection changes, suppresses on /settings, avoids bq import', () => {
    let navTo: ((to: string) => void) | null = null;
    const NavHarness = () => {
      navTo = useNavigate();
      return null;
    };
    const { host } = mount(
      createElement(
        MemoryRouter,
        { initialEntries: ['/'] },
        createElement(NavHarness),
        createElement(AuthGate)
      )
    );
    const hasDialog = () => Boolean(host.querySelector('[role="dialog"]'));
    dispatchAuth({ scope: 'agent', target: 'http://agent-a.test:6800' });
    act(() => useConnectionStore.setState({ agentBaseUrl: 'http://agent-b.test:6800' }));
    expect(hasDialog()).toBe(false);

    dispatchAuth({ scope: 'agent', target: 'http://agent-b.test:6800' });
    act(() => useConnectionStore.setState({ agentToken: 'fresh-agent-token' }));
    expect(hasDialog()).toBe(false);

    dispatchAuth({ scope: 'server', target: 'https://server.test/api' });
    act(() => useConnectionStore.setState({ token: 'fresh-server-token' }));
    expect(hasDialog()).toBe(false);

    act(() => useConnectionStore.setState({ token: '' }));
    dispatchAuth({ scope: 'server', target: 'https://server.test/api' });
    click(
      [...host.querySelectorAll('a')].find((a) => a.textContent?.includes('Open Settings')) ?? null
    );
    expect(hasDialog()).toBe(false);
    dispatchAuth({ scope: 'server', target: 'https://server.test/api' });
    expect(hasDialog()).toBe(false);

    act(() => navTo?.('/queues'));
    dispatchAuth({ scope: 'server', target: 'https://server.test/api' });
    expect(hasDialog()).toBe(true);
    expect(
      readFileSync(new URL('../src/components/AuthGate.tsx', import.meta.url), 'utf8')
    ).not.toContain("from '@/lib/bq'");
  });
});

describe('ConnectionBadge, AreaChart, Pagination, s3Store & shell memoization', () => {
  test('ConnectionBadge ring, AreaChart dataMax/clamping/memo, and Pagination guard', async () => {
    globalThis.fetch = (() => Promise.resolve(Response.json({ ok: true }))) as typeof fetch;
    const badge = mount(createElement(ConnectionBadge));
    await settle(5);
    const cls = badge.host.querySelector('select')?.className ?? '';
    expect(cls).toContain('focus-visible:outline-none');
    expect(cls).toContain('focus-visible:ring-2');
    expect(cls).not.toMatch(/(?:^|\s)outline-none(?:\s|$)/);

    expect((AreaChart as unknown as { $$typeof?: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
    const z = mount(
      createElement(AreaChart, {
        height: 100,
        series: [{ label: 'z', color: '#fff', points: [0, -10, 0] }],
      })
    );
    expect(z.host.querySelector('.sr-only')?.textContent).toBe('latest 0, max 0');
    expect(z.host.querySelector('path')?.getAttribute('d')).toBe(
      'M0.0,90.0 L300.0,90.0 L600.0,90.0'
    );
    const tiny = mount(
      createElement(AreaChart, {
        height: 100,
        series: [{ label: 't', color: '#fff', points: [0.2, 0.4] }],
      })
    );
    expect(tiny.host.querySelector('.sr-only')?.textContent).toBe('latest 0.4, max 0.4');
    const pg = (hasNext: boolean) =>
      mount(createElement(Pagination, { page: 0, pageSize: 25, hasNext, onPageChange: () => {} }))
        .host;
    expect(pg(false).innerHTML).toBe('');
    expect(pg(true).textContent).toContain('Page 1');
  });

  test('s3Store preserves fields on over-length patch, dedupes writes, shell memoizes', () => {
    useS3Store.getState().set({ bucket: 'prod-backups', region: 'eu-west-1' });
    useS3Store.getState().set({ bucket: 'x'.repeat(300), region: 'r'.repeat(200) });
    expect(useS3Store.getState()).toMatchObject({ bucket: 'prod-backups', region: 'eu-west-1' });

    const storage = globalThis.localStorage;
    const origDesc = Object.getOwnPropertyDescriptor(storage, 'setItem');
    const origSetItem = storage.setItem.bind(storage);
    let writes = 0;
    Object.defineProperty(storage, 'setItem', {
      configurable: true,
      value: (k: string, v: string) => {
        writes += 1;
        return origSetItem(k, v);
      },
    });
    try {
      useS3Store.getState().set({ accessKeyId: 'A' });
      useS3Store.getState().set({ accessKeyId: 'AK', secretAccessKey: 'S', sessionToken: 'T' });
      expect(writes).toBe(0);
    } finally {
      if (origDesc) Object.defineProperty(storage, 'setItem', origDesc);
      else Reflect.deleteProperty(storage, 'setItem');
    }

    const src = readFileSync(
      new URL('../src/components/layout/AppLayout.tsx', import.meta.url),
      'utf8'
    );
    expect(src).not.toContain("import { Copilot } from '@/components/copilot/Copilot'");
    expect(src).toContain('retryableLazy(');
    for (const Comp of [Topbar, SidebarFooter, Toaster, AlertEngine]) {
      expect((Comp as unknown as { $$typeof?: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
    }
  });
});
