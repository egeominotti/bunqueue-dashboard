import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { ensureDom } from './domSetup';

ensureDom();

export const realFetch = globalThis.fetch;
export const cleanups: Array<() => void> = [];
export const json = (v: unknown, status = 200) => Response.json(v, { status });

const restorers: Array<() => void> = [];

export function setupPolishTestEnv() {
  ensureDom();
  const prevHtml = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement');
  Object.defineProperty(globalThis, 'HTMLElement', {
    configurable: true,
    value: window.HTMLElement,
  });
  restorers.push(() =>
    prevHtml
      ? Object.defineProperty(globalThis, 'HTMLElement', prevHtml)
      : Reflect.deleteProperty(globalThis, 'HTMLElement')
  );
  useConnectionStore.setState({
    profiles: [
      { id: 'default', name: 'Local', baseUrl: 'http://polish.test', agentBaseUrl: 'http://ag.t' },
    ],
    activeProfileId: 'default',
    baseUrl: 'http://polish.test',
    agentBaseUrl: 'http://ag.t',
    token: 'tok',
    agentToken: '',
    refreshMs: 60_000,
  });
}

export function teardownPolishTestEnv() {
  for (const fn of cleanups.splice(0)) fn();
  for (const fn of restorers.splice(0).reverse()) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    profiles: [
      {
        id: 'default',
        name: 'Local Bunqueue',
        baseUrl: '/api',
        agentBaseUrl: 'http://localhost:6800',
      },
    ],
    activeProfileId: 'default',
    baseUrl: '/api',
    agentBaseUrl: 'http://localhost:6800',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
}

export function mount(el: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(el));
  return { host, unmount };
}

export function setInput(el: HTMLInputElement, value: string) {
  const key = Object.getOwnPropertyNames(el).find((k) => k.startsWith('__reactProps$'))!;
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
      el,
      value
    );
    (el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[key].onChange?.({
      target: el,
      currentTarget: el,
    });
  });
}

export function pressKey(el: HTMLElement, keyName: string) {
  const propKey = Object.getOwnPropertyNames(el).find((k) => k.startsWith('__reactProps$'))!;
  act(() => {
    (el as unknown as Record<string, { onKeyDown?: (e: unknown) => void }>)[propKey].onKeyDown?.({
      key: keyName,
      preventDefault() {},
      target: el,
      currentTarget: el,
    });
  });
}
