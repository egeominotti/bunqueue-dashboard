import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { DiscoveryFilters } from '../src/features/discovery/DiscoveryFilters';
import { useActivityStream } from '../src/lib/useActivityStream';
import { useScopedState } from '../src/lib/useScopedState';
import { QueryRunner } from '../src/pages/control/database/QueryRunner';
import { WaitForJobAction } from '../src/pages/control/job/WaitForJobAction';
import { LogsPro } from '../src/pages/control/LogsPro';
import { QueueWorkersCard } from '../src/pages/control/queue/QueueWorkersCard';
import { StatusConsole } from '../src/pages/control/server/StatusConsole';
import * as h from './control-pages-stable-fixes.helpers';
import { renderHook, settle } from './domSetup';
import { changeControl } from './flow-operation-races.helpers';

h.installStableFixHooks();
const realFetch = globalThis.fetch;

beforeEach(() =>
  useConnectionStore.setState({
    activeProfileId: 'a',
    baseUrl: 'http://server-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: 'tok-a',
    agentToken: 'agent-a',
    refreshMs: 60_000,
  })
);
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('Adversarial review — Frontend state resets & safety', () => {
  test('useScopedState resets on A -> B -> A without resurrecting prior scope state', () => {
    const hook = renderHook(({ s }: { s: string }) => useScopedState(s, 'idle'), { s: 'A' });
    try {
      act(() => hook.result.current[1]('busy'));
      expect(hook.result.current[0]).toBe('busy');
      hook.rerender({ s: 'B' });
      expect(hook.result.current[0]).toBe('idle');
      hook.rerender({ s: 'A' });
      expect(hook.result.current[0]).toBe('idle');
    } finally {
      hook.unmount();
    }
  });

  test('useActivityStream does not resurrect stale events/connected on A -> B -> A', async () => {
    let callIdx = 0;
    globalThis.fetch = (() => {
      const idx = ++callIdx;
      const stream = new ReadableStream<Uint8Array>({
        start(ctrl) {
          if (idx === 1) {
            ctrl.enqueue(
              new TextEncoder().encode(
                'data: {"connected":true}\n\nevent: job:completed\ndata: {"jobId":"old"}\n\n'
              )
            );
          }
        },
      });
      return Promise.resolve(
        new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
      );
    }) as typeof fetch;

    const hook = renderHook(({ q }: { q: string }) => useActivityStream(q), { q: 'emails' });
    try {
      await settle(220);
      expect(hook.result.current.connected).toBe(true);
      expect(hook.result.current.events.length).toBe(1);
      hook.rerender({ q: 'billing' });
      expect(hook.result.current.connected).toBe(false);
      hook.rerender({ q: 'emails' });
      expect(hook.result.current.connected).toBe(false);
      expect(hook.result.current.events).toEqual([]);
    } finally {
      hook.unmount();
    }
  });

  test('QueryRunner unlocks Run after A -> B -> A connection switch while query is in flight', () => {
    globalThis.fetch = (() => new Promise<Response>(() => {})) as typeof fetch;
    const view = h.render(createElement(QueryRunner, { editorRef: { current: null } }));
    h.click(h.button(view.host, 'Run'));
    expect(h.button(view.host, 'Running…').disabled).toBe(true);
    act(() => useConnectionStore.setState({ baseUrl: 'http://server-b.test' }));
    act(() => useConnectionStore.setState({ baseUrl: 'http://server-a.test' }));
    expect(h.button(view.host, 'Run').disabled).toBe(false);
  });

  test('DiscoveryFilters, StatusConsole, QueueWorkersCard, WaitForJobAction & LogsPro guards', async () => {
    const dfHost = document.createElement('div');
    document.body.appendChild(dfHost);
    const dfRoot = createRoot(dfHost);
    act(() =>
      dfRoot.render(
        createElement(DiscoveryFilters, { query: { text: undefined }, onChange: () => {} })
      )
    );
    const input = dfHost.querySelector('input') as HTMLInputElement;
    changeControl(input, 'urgent');
    expect(input.value).toBe('urgent');
    act(() =>
      dfRoot.render(
        createElement(DiscoveryFilters, { query: { text: 'urgent' }, onChange: () => {} })
      )
    );
    act(() =>
      dfRoot.render(
        createElement(DiscoveryFilters, { query: { text: undefined }, onChange: () => {} })
      )
    );
    expect(input.value).toBe('');
    act(() => dfRoot.unmount());
    dfHost.remove();

    const statusView = h.render(
      createElement(StatusConsole, {
        status: {
          status: 'running',
          managementMode: 'external',
          externalUrl: 'javascript:alert(1)',
          reachable: true,
        } as never,
        agentBase: 'http://agent-a.test',
        stale: false,
        vitals: null,
        transitioning: false,
        busy: null,
        onStart: () => {},
        onStop: () => {},
        onRestart: () => {},
      })
    );
    expect(statusView.host.querySelector('a[href^="javascript:"]')).toBeNull();

    globalThis.fetch = ((inputUrl: RequestInfo | URL) => {
      const p = new URL(String(inputUrl)).pathname;
      if (p.endsWith('/workers')) return Promise.resolve(h.json({ ok: true, workers: [null, {}] }));
      return Promise.resolve(h.json({ ok: true, counts: {} }));
    }) as typeof fetch;
    const workersView = h.render(
      createElement(MemoryRouter, {}, createElement(QueueWorkersCard, { queue: 'orders' }))
    );
    await settle(20);
    expect(workersView.host.textContent).toBe('');

    globalThis.fetch = (() => new Promise<Response>(() => {})) as typeof fetch;
    const wHost = document.createElement('div');
    document.body.appendChild(wHost);
    const wRoot = createRoot(wHost);
    act(() => wRoot.render(createElement(WaitForJobAction, { jobId: 'j1', disabled: false })));
    h.click(h.button(wHost, 'Wait for completion (15s)'));
    expect(wHost.textContent).toContain('Cancel wait');
    act(() => wRoot.render(createElement(WaitForJobAction, { jobId: 'j2', disabled: false })));
    expect(wHost.textContent).toContain('Wait for completion');
    act(() => wRoot.unmount());
    wHost.remove();

    const logsView = h.render(createElement(MemoryRouter, {}, createElement(LogsPro)));
    h.click(h.button(logsView.host, 'Following · Pause'));
    expect(logsView.host.textContent).toContain('Resume');
    const select = logsView.host.querySelector(
      'select[aria-label="Filter by queue"]'
    ) as HTMLSelectElement;
    changeControl(select, 'emails');
    changeControl(select, '__all__');
    expect(logsView.host.textContent).toContain('Following · Pause');
  });

  test('DiscoveryFilters keeps debounce across unrelated parent re-renders and flushes on blur', async () => {
    const committed: Array<{ text?: string; queue?: string }> = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() =>
        root.render(
          createElement(DiscoveryFilters, {
            query: {},
            onChange: (next) => committed.push({ text: next.text, queue: next.queue }),
          })
        )
      );
      const inputs = Array.from(host.querySelectorAll('input'));
      changeControl(inputs[0]!, 'invoice-123');
      // Simulate parent re-render with a fresh identical query object before debounce fires.
      act(() =>
        root.render(
          createElement(DiscoveryFilters, {
            query: {},
            onChange: (next) => committed.push({ text: next.text, queue: next.queue }),
          })
        )
      );
      await settle(300);
      expect(committed).toEqual([{ text: 'invoice-123', queue: undefined }]);

      changeControl(inputs[1]!, 'orders');
      act(() => {
        inputs[1]!.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true }));
      });
      expect(committed.at(-1)).toEqual({ text: 'invoice-123', queue: 'orders' });
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
});
