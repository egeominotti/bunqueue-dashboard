import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Copilot, CopilotBoundary } from '../src/components/copilot/Copilot';
import { CopilotPanel } from '../src/components/copilot/CopilotPanel';
import {
  COPILOT_STORAGE_KEY,
  useCopilotStore,
} from '../src/components/dashboard/stores/copilotStore';
import { useGlobalModalStore } from '../src/components/dashboard/stores/globalModalStore';
import { abortActive, clearChat, sendMessage } from '../src/lib/copilot/runtime';
import { retryableLazy } from '../src/lib/retryableLazy';
import { ensureDom, settle } from './domSetup';

ensureDom();
const cleanups: Array<() => void> = [];
const realFetch = globalThis.fetch;
let restoreRaf: (() => void) | null = null;

function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host, { onCaughtError: () => {}, onUncaughtError: () => {} });
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(element));
  return { host, root, unmount };
}

function setTextarea(el: HTMLTextAreaElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set?.call(
      el,
      value
    );
    const key = Object.getOwnPropertyNames(el).find((k) => k.startsWith('__reactProps$'));
    const p = key
      ? (el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[key]
      : null;
    p?.onChange?.({ target: el });
  });
}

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
  abortActive();
  clearChat();
  useGlobalModalStore.getState().reset();
  useCopilotStore.setState({
    open: false,
    config: { provider: 'anthropic', baseURL: '', model: 'claude-3-5-haiku-latest', apiKey: '' },
    messages: [],
    pending: [],
    busy: false,
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  abortActive();
  restoreRaf?.();
  globalThis.fetch = realFetch;
  useGlobalModalStore.getState().reset();
  useCopilotStore.getState().setOpen(false);
  useCopilotStore.getState().clear();
  localStorage.removeItem(COPILOT_STORAGE_KEY);
});

describe('Copilot focus trap & CopilotBoundary unmount reset', () => {
  test('Tab/Shift+Tab cycles dialog controls and never focuses backdrop', async () => {
    const { host } = mount(createElement(Copilot));
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Open Copilot"]')?.click());
    await settle(30);

    const backdrop = host.querySelector<HTMLButtonElement>('[aria-label="Close Copilot"]');
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]') as HTMLElement;
    const sel =
      'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"])';
    const items = [...dialog.querySelectorAll<HTMLElement>(sel)];
    const [first, last] = [items[0], items[items.length - 1]];
    expect(document.activeElement === backdrop).toBe(false);

    for (const [start, target, shiftKey] of [
      [last, first, false],
      [first, last, true],
    ] as const) {
      start.focus();
      const ev = new window.KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      act(() => void document.dispatchEvent(ev));
      expect(ev.defaultPrevented).toBe(true);
      expect(document.activeElement === target).toBe(true);
    }
  });

  test('CopilotBoundary resets failed lazy imports on unmount without clicking Close', async () => {
    let online = false;
    let loads = 0;
    const Panel = retryableLazy(async () => {
      loads += 1;
      if (!online) throw new Error('chunk error');
      return { default: () => createElement('div', { role: 'dialog' }, 'Loaded') };
    });
    const tree = () =>
      createElement(
        CopilotBoundary,
        { onClose: () => {} },
        createElement(Suspense, { fallback: null }, createElement(Panel))
      );

    const first = mount(tree());
    await settle(10);
    expect(first.host.textContent).toContain('Copilot failed to load');
    const failedLoads = loads;
    first.unmount();

    online = true;
    const second = mount(tree());
    await settle(10);
    expect(second.host.textContent).toContain('Loaded');
    expect(loads).toBe(failedLoads + 1);
  });
});

describe('CopilotPanel scroll hijack, aria-live, IME & settings form', () => {
  test('skips scroll when scrolled up, scrolls near bottom, announces replies politely', async () => {
    useCopilotStore.getState().setConfig({ apiKey: 'sk-test' });
    const { host } = mount(createElement(CopilotPanel));
    const list = host.querySelector<HTMLDivElement>('div.overflow-y-auto') as HTMLDivElement;
    expect(list.getAttribute('aria-live')).toBeNull();
    const live = host.querySelector<HTMLElement>('.sr-only[aria-live="polite"]');
    expect(live).not.toBeNull();

    let scrollCalls = 0;
    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 300 });
    Object.defineProperty(list, 'scrollTop', { configurable: true, writable: true, value: 100 });
    list.scrollTo = (() => {
      scrollCalls += 1;
    }) as typeof list.scrollTo;

    act(() => {
      useCopilotStore.getState().addUser('hello');
      const id = useCopilotStore.getState().startAssistant();
      useCopilotStore.getState().appendAssistant(id, 'partial token');
    });
    await settle(25);
    expect(scrollCalls).toBe(0);
    expect(live?.textContent ?? '').toBe('');

    list.scrollTop = 690;
    act(() => {
      const msg = useCopilotStore.getState().messages.at(-1);
      if (msg) useCopilotStore.getState().finishAssistant(msg.id);
    });
    await settle(20);
    expect(scrollCalls).toBeGreaterThan(0);
    expect(live?.textContent).toContain('partial token');
  });

  test('textarea ignores composing Enter and settings form validates custom URL', () => {
    globalThis.fetch = (() => new Promise<Response>(() => {})) as typeof fetch;
    useCopilotStore.getState().setConfig({ apiKey: 'sk-test' });
    const { host } = mount(createElement(CopilotPanel));
    const ta = host.querySelector<HTMLTextAreaElement>('textarea[name="copilot-message"]');
    setTextarea(ta as HTMLTextAreaElement, 'hello');
    act(
      () =>
        void ta?.dispatchEvent(
          new window.KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
        )
    );
    expect(useCopilotStore.getState().messages).toHaveLength(0);

    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')?.click());
    expect(host.querySelector('select[name="copilot-provider"]')).not.toBeNull();
    act(() => useCopilotStore.getState().setConfig({ provider: 'custom', baseURL: 'not-a-url' }));
    expect(host.textContent).toContain('Enter a full http(s) endpoint');
  });
});

describe('copilotStore & runtime fixes and optimizations', () => {
  test('copilotStore skips redundant writes, caps messages, runtime fixes & RAF batching', async () => {
    useCopilotStore.getState().setConfig({ model: 'claude-3-5-haiku-latest', apiKey: 'sk-test' });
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
      const id = useCopilotStore.getState().startAssistant();
      for (let i = 0; i < 30; i += 1) useCopilotStore.getState().appendAssistant(id, `tok-${i}`);
      useCopilotStore.getState().setConfig({ apiKey: 'sk-1' });
      useCopilotStore.getState().setConfig({ apiKey: 'sk-test' });
      expect(writes).toBe(0);
    } finally {
      if (origDesc) Object.defineProperty(storage, 'setItem', origDesc);
      else Reflect.deleteProperty(storage, 'setItem');
    }

    for (let i = 0; i < 220; i += 1) useCopilotStore.getState().addUser(`msg-${i}`);
    expect(useCopilotStore.getState().messages).toHaveLength(200);
    expect(useCopilotStore.getState().messages[0]?.content).toBe('msg-20');
    clearChat();

    const s = useCopilotStore.getState();
    s.addUser('u0');
    for (let i = 0; i < 20; i += 1) {
      const aid = s.startAssistant();
      s.appendAssistant(aid, `a${i}`);
      s.finishAssistant(aid);
      s.addUser(`u${i + 1}`);
    }
    let capturedBody: { messages?: Array<{ role: string }> } | null = null;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as {
        messages?: Array<{ role: string }>;
      };
      return new Promise<Response>(() => {});
    }) as typeof fetch;
    void sendMessage('latest');
    await settle(20);
    expect(capturedBody?.messages?.[0]?.role).toBe('user');
    abortActive();
    expect(useCopilotStore.getState().messages.at(-1)?.done).toBe(true);

    globalThis.fetch = (() => Promise.reject('raw string failure')) as typeof fetch;
    await sendMessage('non-error');
    const errMsg = useCopilotStore.getState().messages.at(-1);
    expect(errMsg?.error).toBe(true);
    expect(errMsg?.content).toContain('raw string failure');

    const deltas = Array.from(
      { length: 10 },
      (_, i) =>
        `event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"c${i}-"}}\n\n`
    );
    const sse = [
      'event: message_start\ndata: {"type":"message_start","message":{"id":"m1","type":"message","role":"assistant","content":[],"model":"claude-3-5-haiku-latest","stop_reason":null,"usage":{"input_tokens":1,"output_tokens":1}}}\n\n',
      'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
      ...deltas,
      'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":10}}\n\n',
      'event: message_stop\ndata: {"type":"message_stop"}\n\n',
    ].join('');
    globalThis.fetch = (async () =>
      new Response(sse, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      })) as typeof fetch;

    let appendUpdates = 0;
    let prevLen = 0;
    const unsub = useCopilotStore.subscribe((state) => {
      const last = state.messages.at(-1);
      if (last?.role === 'assistant' && !last.done && last.content.length > prevLen) {
        appendUpdates += 1;
        prevLen = last.content.length;
      }
    });
    try {
      await sendMessage('stream test');
    } finally {
      unsub();
    }
    expect(useCopilotStore.getState().messages.at(-1)).toMatchObject({
      done: true,
      content: 'c0-c1-c2-c3-c4-c5-c6-c7-c8-c9-',
    });
    expect(appendUpdates).toBeLessThan(10);
  });
});
