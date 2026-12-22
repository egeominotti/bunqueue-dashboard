import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { useGlobalModalStore } from '../src/components/dashboard/stores/globalModalStore';
import { ConnectionBadge } from '../src/components/layout/ConnectionBadge';
import { useConnectionHealthStore } from '../src/components/layout/connectionHealth';
import { Topbar } from '../src/components/layout/Topbar';
import { ensureDom, settle } from './domSetup';

ensureDom();
const undo: Array<() => void> = [];
const initConn = useConnectionStore.getState();
// Another test file may leave the shared health store connected: always
// start from the app's first state instead of the one found at import.
const resetHealth = () => useConnectionHealthStore.setState({ state: 'connecting' });

function stub(obj: object, key: string, value: unknown) {
  const prev = Object.getOwnPropertyDescriptor(obj, key);
  Object.defineProperty(obj, key, { configurable: true, value });
  undo.push(() =>
    prev ? Object.defineProperty(obj, key, prev) : Reflect.deleteProperty(obj, key)
  );
}

function mount(el: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  undo.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(<MemoryRouter initialEntries={['/']}>{el}</MemoryRouter>));
  return host;
}

/** The compact node pill shown in the mobile top bar. */
function pillDot(host: HTMLElement) {
  const pill = host.querySelector<HTMLAnchorElement>('a[aria-label^="Active node"]');
  if (!pill) throw new Error('node pill not rendered');
  const dot = pill.querySelector<HTMLElement>('span[aria-hidden="true"]');
  if (!dot) throw new Error('node pill has no status dot');
  return { pill, dot };
}

beforeEach(() => {
  ensureDom();
  useGlobalModalStore.getState().reset();
  useConnectionStore.setState(initConn, true);
  resetHealth();
});

afterEach(() => {
  for (const fn of undo.splice(0).reverse()) fn();
  useConnectionStore.setState(initConn, true);
  resetHealth();
});

describe('mobile top bar node status', () => {
  test('turns red when the active broker is unreachable instead of staying green', async () => {
    let healthCalls = 0;
    stub(globalThis, 'fetch', (input: RequestInfo | URL) => {
      if (String(input).includes('/health')) healthCalls += 1;
      return Promise.resolve(
        Response.json(
          { ok: false, error: 'bunqueue unreachable at http://127.0.0.1:6790' },
          { status: 502 }
        )
      );
    });
    const host = mount(
      <>
        <Topbar />
        <ConnectionBadge />
      </>
    );
    await settle(30);
    const { pill, dot } = pillDot(host);
    expect(dot.className).toContain('bg-danger');
    expect(dot.className).not.toContain('bg-success');
    expect(pill.getAttribute('title')).toContain('offline');
    // The pill reads the sidebar badge's poll: no second health request.
    expect(healthCalls).toBe(1);
  });

  test('turns green soon after the broker starts, not at the next slow poll', async () => {
    let up = false;
    stub(globalThis, 'fetch', () =>
      Promise.resolve(
        up ? Response.json({ ok: true, status: 'healthy' }) : new Response('down', { status: 502 })
      )
    );
    const host = mount(
      <>
        <Topbar />
        <ConnectionBadge />
      </>
    );
    await settle(30);
    expect(pillDot(host).dot.className).toContain('bg-danger');
    up = true;
    await settle(2_300);
    expect(pillDot(host).dot.className).toContain('bg-success');
  });

  test('is green only once the broker answers healthy', async () => {
    stub(globalThis, 'fetch', () =>
      Promise.resolve(Response.json({ ok: true, status: 'healthy' }))
    );
    const host = mount(<Topbar />);
    expect(pillDot(host).dot.className).not.toContain('bg-success');
    act(() => useConnectionHealthStore.getState().report('connected'));
    expect(pillDot(host).dot.className).toContain('bg-success');
  });
});
