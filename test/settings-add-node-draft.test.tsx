import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { ConnectionProfilesCard } from '../src/pages/settings/ConnectionProfilesCard';
import { ensureDom } from './domSetup';

const realConfirm = window.confirm;
const cleanups: Array<() => void> = [];
const confirms: string[] = [];

function mount() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(createElement(ConnectionProfilesCard)));
  return host;
}

function input(host: HTMLElement, name: string) {
  const el = host.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!el) throw new Error(`Missing input ${name}`);
  return el;
}

function type(el: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
      el,
      value
    );
    const key = Object.getOwnPropertyNames(el).find((k) => k.startsWith('__reactProps$'))!;
    const props = (el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[key];
    props?.onChange?.({ target: el, currentTarget: el });
  });
}

function buttonNamed(host: HTMLElement, text: string) {
  return [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
}

function click(host: HTMLElement, text: string) {
  const btn = buttonNamed(host, text);
  if (!btn) throw new Error(`Missing button: ${text}`);
  act(() => btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
}

function submit(host: HTMLElement) {
  act(() => {
    host
      .querySelector('form')!
      .dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  ensureDom();
  confirms.length = 0;
  window.confirm = (message?: string) => {
    confirms.push(String(message));
    return true;
  };
  useConnectionStore.setState({
    profiles: [
      { id: 'a', name: 'Node A', baseUrl: 'http://a.test', agentBaseUrl: 'http://a.agent' },
      { id: 'b', name: 'Node B', baseUrl: 'http://b.test', agentBaseUrl: 'http://b.agent' },
    ],
    activeProfileId: 'a',
    baseUrl: 'http://a.test',
    agentBaseUrl: 'http://a.agent',
    token: '',
    agentToken: '',
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  window.confirm = realConfirm;
});

describe('Add node opens a draft instead of switching the dashboard', () => {
  test('the active node and saved profiles stay untouched until Save', () => {
    const host = mount();
    click(host, 'Add node');

    const state = useConnectionStore.getState();
    expect(state.profiles.map((p) => p.id)).toEqual(['a', 'b']);
    expect(state.activeProfileId).toBe('a');
    expect(state.baseUrl).toBe('http://a.test');
    expect(input(host, 'profile-name').value).toBe('Bunqueue 3');
    expect(input(host, 'server-url').value).toBe('http://localhost:6790');
    expect(host.textContent).toContain('New node, not saved yet.');
    expect(buttonNamed(host, 'Remove')).toBeUndefined();
    expect(buttonNamed(host, 'Add node')?.disabled).toBe(true);
  });

  test('Save creates the node and makes it active', () => {
    const host = mount();
    click(host, 'Add node');
    type(input(host, 'profile-name'), 'Node C');
    type(input(host, 'server-url'), 'http://c.test');
    type(input(host, 'agent-url'), 'http://c.agent');
    submit(host);

    const state = useConnectionStore.getState();
    expect(state.profiles).toHaveLength(3);
    const created = state.profiles[2]!;
    expect(created).toMatchObject({
      name: 'Node C',
      baseUrl: 'http://c.test',
      agentBaseUrl: 'http://c.agent',
    });
    expect(state.activeProfileId).toBe(created.id);
    expect(state.baseUrl).toBe('http://c.test');
    expect(host.textContent).toContain('Added ✓');
    expect(host.textContent).not.toContain('New node, not saved yet.');
    expect(buttonNamed(host, 'Remove')).toBeDefined();
  });

  test('an invalid draft is rejected without creating a node', () => {
    const host = mount();
    click(host, 'Add node');
    type(input(host, 'server-url'), 'not a url');
    submit(host);

    expect(useConnectionStore.getState().profiles).toHaveLength(2);
    expect(host.querySelector('#server-url-error')?.getAttribute('role')).toBe('alert');
    expect(host.textContent).toContain('New node, not saved yet.');
  });

  test('Cancel discards the draft and restores the active node form', () => {
    const host = mount();
    click(host, 'Add node');
    type(input(host, 'server-url'), 'http://c.test');
    click(host, 'Cancel');

    expect(useConnectionStore.getState().profiles).toHaveLength(2);
    expect(input(host, 'profile-name').value).toBe('Node A');
    expect(input(host, 'server-url').value).toBe('http://a.test');
    expect(host.textContent).not.toContain('New node, not saved yet.');
  });

  test('switching node with an open draft asks before discarding it', () => {
    const host = mount();
    click(host, 'Add node');
    const select = host.querySelector<HTMLSelectElement>(
      'select[aria-label="Active Bunqueue node"]'
    )!;
    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set?.call(
        select,
        'b'
      );
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    expect(confirms).toEqual(['Discard the new node?']);
    expect(useConnectionStore.getState().activeProfileId).toBe('b');
    expect(useConnectionStore.getState().profiles).toHaveLength(2);
    expect(input(host, 'profile-name').value).toBe('Node B');
  });
});
