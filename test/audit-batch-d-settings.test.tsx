import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, Profiler, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MAX_CONNECTION_PROFILES } from '../src/components/dashboard/stores/connectionProfiles';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { AppearanceCard } from '../src/pages/settings/AppearanceCard';
import { ConnectionProfilesCard } from '../src/pages/settings/ConnectionProfilesCard';
import { ensureDom } from './domSetup';

const realConfirm = window.confirm;
const cleanups: Array<() => void> = [];

function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(element));
  return { host, unmount };
}

function setControl(el: HTMLInputElement | HTMLSelectElement, value: string) {
  act(() => {
    const proto =
      el.tagName === 'SELECT'
        ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
    if (el.tagName === 'SELECT') {
      el.dispatchEvent(new window.Event('change', { bubbles: true }));
      return;
    }
    const key = Object.getOwnPropertyNames(el).find((k) => k.startsWith('__reactProps$'))!;
    const props = (el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[key];
    props?.onChange?.({ target: el, currentTarget: el });
  });
}

function clickButton(host: HTMLElement, text: string) {
  const btn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  if (!btn) throw new Error(`Missing button: ${text}`);
  act(() => btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
}

beforeEach(() => {
  ensureDom();
  window.confirm = () => true;
  useConnectionStore.setState({
    profiles: [
      { id: 'a', name: 'Node A', baseUrl: 'http://a.test', agentBaseUrl: 'http://a.agent' },
      { id: 'b', name: 'Node B', baseUrl: 'http://b.test', agentBaseUrl: 'http://b.agent' },
    ],
    activeProfileId: 'a',
    baseUrl: 'http://a.test',
    agentBaseUrl: 'http://a.agent',
    token: 'tok-a',
    agentToken: 'ag-a',
    refreshMs: 3000,
  });
  useConnectionStore.getState().activateProfile('b');
  useConnectionStore.getState().setToken('tok-b');
  useConnectionStore.getState().setAgentToken('ag-b');
  useConnectionStore.getState().activateProfile('a');
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  window.confirm = realConfirm;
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
});

describe('Batch D — Settings security, validation, durability & perf', () => {
  test('resets secret visibility on profile switch and confirms before discarding dirty edits', () => {
    let confirmCalls = 0;
    window.confirm = () => {
      confirmCalls += 1;
      return false;
    };
    const { host } = mount(createElement(ConnectionProfilesCard));

    // Reveal Node A bearer token, then switch cleanly (not dirty -> no confirm).
    const showBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Show bearer token (optional)"]'
    )!;
    act(() => showBtn.click());
    expect(host.querySelector<HTMLInputElement>('#bearer-token')?.type).toBe('text');

    const select = host.querySelector<HTMLSelectElement>(
      'select[aria-label="Active Bunqueue node"]'
    )!;
    setControl(select, 'b');
    expect(confirmCalls).toBe(0);
    expect(useConnectionStore.getState().activeProfileId).toBe('b');
    expect(host.querySelector<HTMLInputElement>('#bearer-token')?.type).toBe('password');

    // Make Node B dirty and attempt switch — declining confirm keeps Node B & unsaved draft.
    const urlInput = host.querySelector<HTMLInputElement>('input[name="server-url"]')!;
    setControl(urlInput, 'http://b-edited.test');
    setControl(select, 'a');
    expect(confirmCalls).toBe(1);
    expect(useConnectionStore.getState().activeProfileId).toBe('b');
    expect(urlInput.value).toBe('http://b-edited.test');
  });

  test('form submit rejects blank name, adds role="alert" on URL errors, and saves via Enter/submit', () => {
    const { host } = mount(createElement(ConnectionProfilesCard));
    const form = host.querySelector('form');
    expect(form).not.toBeNull();
    const saveBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Save'
    );
    expect(saveBtn?.type).toBe('submit');

    setControl(host.querySelector<HTMLInputElement>('input[name="profile-name"]')!, '   ');
    setControl(host.querySelector<HTMLInputElement>('input[name="server-url"]')!, 'ftp://bad');
    setControl(host.querySelector<HTMLInputElement>('input[name="agent-url"]')!, 'javascript:x');
    act(() => {
      form!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(host.querySelector('#server-url-error')?.getAttribute('role')).toBe('alert');
    expect(host.querySelector('#agent-url-error')?.getAttribute('role')).toBe('alert');
    expect(useConnectionStore.getState().profiles[0]?.name).toBe('Node A');

    // Fix URLs but keep blank name -> still rejected.
    setControl(host.querySelector<HTMLInputElement>('input[name="server-url"]')!, 'http://a.test');
    setControl(host.querySelector<HTMLInputElement>('input[name="agent-url"]')!, 'http://a.agent');
    act(() => {
      form!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(host.textContent).not.toContain('Saved ✓');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });

  test('Add node surfaces storage persistence failure and disables at MAX_CONNECTION_PROFILES', () => {
    const storage = globalThis.localStorage;
    const original = Object.getOwnPropertyDescriptor(storage, 'setItem');
    Object.defineProperty(storage, 'setItem', {
      configurable: true,
      value: () => {
        const err = new Error('quota');
        err.name = 'QuotaExceededError';
        throw err;
      },
    });
    try {
      const { host } = mount(createElement(ConnectionProfilesCard));
      clickButton(host, 'Add node');
      expect(host.textContent).not.toContain('session only');
      act(() => {
        host
          .querySelector('form')!
          .dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      });
      expect(host.textContent).toContain('session only');
      expect(host.textContent).toContain('QuotaExceededError');
    } finally {
      if (original) Object.defineProperty(storage, 'setItem', original);
      else Reflect.deleteProperty(storage, 'setItem');
    }

    const fullProfiles = Array.from({ length: MAX_CONNECTION_PROFILES }, (_, i) => ({
      id: `p-${i}`,
      name: `Node ${i}`,
      baseUrl: `http://n${i}.test`,
      agentBaseUrl: `http://a${i}.test`,
    }));
    act(() => {
      useConnectionStore.setState({ profiles: fullProfiles, activeProfileId: 'p-0' });
    });
    const { host: fullHost } = mount(createElement(ConnectionProfilesCard));
    const addBtn = [...fullHost.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Add node'
    );
    expect(addBtn?.disabled).toBe(true);
  });

  test('AppearanceCard preserves custom refreshMs and refreshMs change does not re-render ConnectionProfilesCard', () => {
    useConnectionStore.setState({ refreshMs: 7500 });
    const { host: appearanceHost } = mount(createElement(AppearanceCard));
    const refreshSelect = appearanceHost.querySelector<HTMLSelectElement>(
      'select[name="refresh-interval"]'
    )!;
    expect(refreshSelect.value).toBe('7500');
    expect([...refreshSelect.querySelectorAll('option')].map((o) => o.value)).toContain('7500');

    let cardRenders = 0;
    mount(
      createElement(
        Profiler,
        {
          id: 'conn-card',
          onRender: () => {
            cardRenders += 1;
          },
        },
        createElement(ConnectionProfilesCard)
      )
    );
    const before = cardRenders;
    act(() => useConnectionStore.getState().setRefreshMs(10_000));
    expect(cardRenders).toBe(before);
  });
});
