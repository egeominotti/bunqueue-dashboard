import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, Fragment, type ReactElement, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CommandPalette } from '../src/components/CommandPalette';
import { Copilot } from '../src/components/copilot/Copilot';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { useCopilotStore } from '../src/components/dashboard/stores/copilotStore';
import { useGlobalModalStore } from '../src/components/dashboard/stores/globalModalStore';
import { useToastStore } from '../src/components/dashboard/stores/toastStore';
import { AppLayout } from '../src/components/layout/AppLayout';
import { Sidebar } from '../src/components/layout/Sidebar';
import { Topbar } from '../src/components/layout/Topbar';
import { AreaChart } from '../src/components/ui/AreaChart';
import { PageSkeleton, SkeletonBlock } from '../src/components/ui/feedback';
import { Pagination } from '../src/components/ui/Pagination';
import { StatCard } from '../src/components/ui/StatCard';
import { Toaster } from '../src/components/ui/Toaster';
import { useAlertRuntimeStore } from '../src/lib/useAlertEngine';
import { usePageShortcuts } from '../src/lib/usePageShortcuts';
import { ensureDom, settle } from './domSetup';

ensureDom();
const undo: Array<() => void> = [];
const initConn = useConnectionStore.getState();

function stub(obj: object, key: string, value: unknown) {
  const prev = Object.getOwnPropertyDescriptor(obj, key);
  Object.defineProperty(obj, key, { configurable: true, value });
  undo.push(() =>
    prev ? Object.defineProperty(obj, key, prev) : Reflect.deleteProperty(obj, key)
  );
}
function resetStores() {
  useGlobalModalStore.getState().reset();
  useCopilotStore.getState().setOpen(false);
  useAlertRuntimeStore.setState({ breaching: [], status: 'idle', error: null });
  useToastStore.setState({ toasts: [] });
  useConnectionStore.setState(initConn, true);
}
function mount(el: ReactElement, path?: string) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  undo.push(unmount);
  act(() => root.render(path ? <MemoryRouter initialEntries={[path]}>{el}</MemoryRouter> : el));
  return { host, unmount };
}
function setQuery(host: HTMLElement, value: string) {
  const inp = host.querySelector<HTMLInputElement>('input[role="combobox"]') as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    set?.call(inp, value);
    const k = Object.getOwnPropertyNames(inp).find((n) => n.startsWith('__reactProps$'));
    const p = k ? (inp as unknown as Record<string, { onChange?: (e: unknown) => void }>)[k] : null;
    p?.onChange?.({ target: inp, currentTarget: inp });
  });
}

const fire = (t: EventTarget, ev: Event) => act(() => void t.dispatchEvent(ev));
const openCmd = () => fire(window, new window.Event('command-palette:open'));
const pick = (h: HTMLElement, s: string) =>
  act(() =>
    [...h.querySelectorAll<HTMLButtonElement>('[role="option"]')]
      .find((b) => b.textContent?.includes(s))
      ?.click()
  );
const prof = (id: string, name: string, baseUrl: string) => ({
  id,
  name,
  baseUrl,
  agentBaseUrl: 'http://localhost:6800',
});
const isMemo = (c: unknown) => (c as { $$typeof?: symbol }).$$typeof === Symbol.for('react.memo');
const pair = (...nodes: ReactElement[]) => createElement(Fragment, null, ...nodes);

beforeEach(() => {
  ensureDom();
  const raf = (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0);
  stub(globalThis, 'HTMLElement', window.HTMLElement);
  stub(globalThis, 'requestAnimationFrame', raf);
  stub(globalThis, 'cancelAnimationFrame', (id: number) => clearTimeout(id));
  stub(globalThis, 'fetch', () => Promise.resolve(Response.json({ ok: true })));
  resetStores();
});

afterEach(() => {
  for (const fn of undo.splice(0).reverse()) fn();
  resetStores();
});

describe('Wave 3 U1 shell polish', () => {
  test('usePageShortcuts handles /, r, ignores editables/modifiers/modals; StatCard renders Link', () => {
    let refreshes = 0;
    function Harness() {
      const searchRef = useRef<HTMLInputElement>(null);
      usePageShortcuts({ searchRef, onRefresh: () => (refreshes += 1) });
      return (
        <div>
          <input ref={searchRef} id="s" defaultValue="abc" />
          <textarea id="ta" />
          <div id="ce" contentEditable="true" />
          <StatCard label="Failed" value={12} tone="red" to="/failures" />
          <StatCard label="Active" value={4} compact />
        </div>
      );
    }
    const { host } = mount(<Harness />, '/');
    const search = host.querySelector<HTMLInputElement>('#s') as HTMLInputElement;
    const key = (t: EventTarget, init: KeyboardEventInit) =>
      fire(t, new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    key(window, { key: '/' });
    expect(document.activeElement === search).toBe(true);
    search.blur();
    key(window, { key: 'r' });
    expect(refreshes).toBe(1);
    key(host.querySelector('#ta') as HTMLElement, { key: 'r' });
    key(host.querySelector('#ce') as HTMLElement, { key: 'r' });
    key(window, { key: 'r', ctrlKey: true });
    key(window, { key: 'R', shiftKey: true });
    key(window, { key: 'r', isComposing: true });
    useGlobalModalStore.getState().request('command-palette');
    key(window, { key: '/' });
    key(window, { key: 'r' });
    expect(document.activeElement === search).toBe(false);
    expect(refreshes).toBe(1);

    const link = host.querySelector<HTMLAnchorElement>('a[href="/failures"]');
    expect(Boolean(link) && link?.textContent?.includes('Failed')).toBe(true);
    expect(link?.className).toContain('focus-visible:outline-2');
    expect(host.querySelectorAll('a')).toHaveLength(1);
  });

  test('CommandPalette synonyms, smart jumps, nodes, sole tabbable & opt-in Copilot event', async () => {
    const profiles = [prof('local', 'Local', '/api'), prof('prod', 'Prod EU', 'https://eu.test')];
    useConnectionStore.setState({ profiles, activeProfileId: 'local' });
    let loc = '/';
    const Spy = () => {
      const l = useLocation();
      loc = `${l.pathname}${l.search}`;
      return null;
    };
    const prevCopilot = process.env.VITE_ENABLE_COPILOT;
    delete process.env.VITE_ENABLE_COPILOT;
    undo.push(() => {
      if (prevCopilot === undefined) delete process.env.VITE_ENABLE_COPILOT;
      else process.env.VITE_ENABLE_COPILOT = prevCopilot;
    });
    stub(navigator, 'platform', 'Linux x86_64');
    stub(navigator, 'userAgentData', undefined);
    const view = mount(pair(<Spy />, <CommandPalette />), '/');
    openCmd();
    await settle(5);
    const dlg = view.host.querySelector<HTMLElement>('[role="dialog"]') as HTMLElement;
    const sel =
      'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"])';
    expect(dlg.querySelectorAll(sel)).toHaveLength(1);
    expect(dlg.querySelector(sel) === dlg.querySelector('input[role="combobox"]')).toBe(true);
    expect(dlg.textContent).toContain('Ctrl+K');
    expect(dlg.textContent).not.toContain('Open Copilot');
    setQuery(view.host, 'sql query');
    const opts = [...dlg.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    expect(opts.every((b) => b.tabIndex === -1)).toBe(true);
    expect(opts[0]?.textContent).toContain('Database');
    const jumps: ReadonlyArray<[string, string]> = [
      ['Inspect job "j 1"', '/job?id=j%201'],
      ['Inspect custom ID "j 1"', '/job?custom=j%201'],
      ['Open queue "j 1"', '/queues/j%201'],
      ['Global search for "j 1"', '/search?text=j%201'],
    ];
    for (const [label, expected] of jumps) {
      if (!view.host.querySelector('[role="dialog"]')) openCmd();
      setQuery(view.host, 'j 1');
      pick(view.host, label);
      expect(loc).toBe(expected);
    }
    openCmd();
    setQuery(view.host, 'prod eu');
    pick(view.host, 'Prod EU');
    expect(useConnectionStore.getState().activeProfileId).toBe('prod');
    view.unmount();
    process.env.VITE_ENABLE_COPILOT = '1';
    const cp = mount(pair(<CommandPalette />, <Copilot />), '/');
    openCmd();
    pick(cp.host, 'Open Copilot');
    await settle(15);
    expect(useCopilotStore.getState().open).toBe(true);
    expect(useGlobalModalStore.getState().active).toBe('copilot');
    cp.unmount();
    resetStores();
    fire(window, new window.CustomEvent('copilot:open'));
    expect(useCopilotStore.getState().open).toBe(false);
  });

  test('AreaChart hover draws crosshair & readout while preserving path d, memo & sr-only', () => {
    expect(isMemo(AreaChart)).toBe(true);
    const series = [
      { label: 'Pushed', color: '#ec4899', points: [10, 40, 20], area: true },
      { label: 'Failed', color: '#f87171', points: [0, 5, 2] },
    ];
    const fmt = (v: number) => `${v}/s`;
    const { host } = mount(
      <AreaChart height={100} xLabels={['t0', 't1', 't2']} formatValue={fmt} series={series} />
    );
    const svg = host.querySelector('svg') as SVGSVGElement;
    const before = [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d'));
    expect(host.querySelector('.sr-only')?.textContent).toBe('latest 20/s, max 40/s');
    svg.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 100 }) as DOMRect;
    fire(svg, new window.PointerEvent('pointermove', { clientX: 150, bubbles: true }));
    expect(Boolean(svg.querySelector('line[stroke-dasharray="2 2"]'))).toBe(true);
    expect(svg.querySelectorAll('circle')).toHaveLength(2);
    expect(host.textContent).toMatch(/t1.*40\/s.*5\/s/);
    expect([...svg.querySelectorAll('path')].map((p) => p.getAttribute('d'))).toEqual(before);
    fire(svg, new window.PointerEvent('pointerout', { bubbles: true }));
    expect(Boolean(svg.querySelector('line[stroke-dasharray="2 2"]'))).toBe(false);
  });

  test('Skeletons, focus rings, Sidebar alerts badge, Topbar breadcrumbs & AppLayout fallback', async () => {
    useToastStore.setState({ toasts: [{ id: 1, level: 'info', title: 'Saved', ttlMs: 60_000 }] });
    const pg = <Pagination page={1} pageSize={10} total={30} onPageChange={() => {}} />;
    const ui = mount(pair(<PageSkeleton />, <SkeletonBlock className="h-4" />, pg, <Toaster />));
    expect(ui.host.querySelector('[role="status"]')?.textContent).toContain('Loading…');
    expect(Boolean(ui.host.querySelector('.motion-reduce\\:animate-none'))).toBe(true);
    expect(isMemo(Toaster)).toBe(true);
    for (const b of ui.host.querySelectorAll('button')) {
      expect(b.className.includes('focus-visible:outline-2')).toBe(true);
      expect(b.className.includes('outline-none')).toBe(false);
    }
    const mk = (id: string) =>
      ({
        ruleId: id,
        ruleName: id,
        metricLabel: 'DLQ',
        operator: '>',
        threshold: 0,
        value: 3,
        queue: '',
        at: 1,
      }) as const;
    useAlertRuntimeStore.setState({ breaching: [mk('r1'), mk('r2')] });
    const sb = mount(<Sidebar open />, '/alerts');
    await settle(5);
    const link = sb.host.querySelector<HTMLAnchorElement>('a[href="/alerts"]') as HTMLAnchorElement;
    expect(link.querySelector('[aria-hidden="true"]:not(svg)')?.textContent).toBe('2');
    const visText = [...link.childNodes]
      .filter((n) => !(n instanceof window.HTMLElement && n.getAttribute('aria-hidden') === 'true'))
      .reduce((acc, n) => acc + (n.textContent ?? ''), '');
    expect(visText.trim()).toBe('Alerts');
    expect(link.className).toContain('focus-visible:outline-2');
    sb.unmount();
    ui.unmount();
    const profiles = [prof('n1', 'Staging US', 'https://stg.test')];
    useConnectionStore.setState({ profiles, activeProfileId: 'n1' });
    stub(navigator, 'platform', 'MacIntel');
    stub(navigator, 'userAgentData', undefined);
    const crumbs: ReadonlyArray<[string, string, string, string, string]> = [
      ['/queues/email%20jobs', '/queues', 'Queues', 'email jobs', 'email jobs · Queue'],
      ['/jobs/bulk-add', '/jobs', 'Jobs', 'Bulk Add', 'Bulk Add Jobs'],
      ['/metrics/history', '/metrics', 'Metrics', 'Metric history', 'Native metric history'],
      ['/workflows/archive', '/workflows', 'Workflows', 'Archive', 'Workflow · Archive'],
    ];
    for (const [path, href, parent, current, title] of crumbs) {
      const v = mount(<Topbar />, path);
      await settle(2);
      expect(document.title).toBe(`${title} · bunqueue`);
      const nav = v.host.querySelector('nav[aria-label="Breadcrumb"]');
      expect(nav?.querySelector(`a[href="${href}"]`)?.textContent).toBe(parent);
      expect(nav?.textContent).toContain(current);
      expect(v.host.querySelector('kbd')?.textContent).toBe('⌘K');
      expect(v.host.querySelector('[aria-label="Active node: Staging US"]')?.className).toContain(
        'lg:hidden'
      );
      v.unmount();
    }
    const noop = () => {};
    const mq = { matches: false, addEventListener: noop, removeEventListener: noop };
    stub(window, 'matchMedia', () => mq);
    const Never = () => {
      throw new Promise(noop);
    };
    const indexRoute = <Route index element={<Never />} />;
    const app = mount(
      <Routes>
        <Route path="/" element={<AppLayout />}>
          {indexRoute}
        </Route>
      </Routes>,
      '/'
    );
    await settle(5);
    expect(app.host.querySelector('[role="status"]')?.textContent).toContain('Loading…');
    expect(Boolean(app.host.querySelector('.motion-reduce\\:animate-none'))).toBe(true);
  });
});
