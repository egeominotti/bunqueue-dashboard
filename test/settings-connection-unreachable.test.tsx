import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { Settings } from '../src/pages/Settings';
import { connectionTestFailure } from '../src/pages/settings/health';
import { ensureDom, settle } from './domSetup';

const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];
const PROFILE = {
  id: 'default',
  name: 'Local Bunqueue',
  baseUrl: 'http://127.0.0.1:59999',
  agentBaseUrl: 'http://127.0.0.1:59998',
};

function resetStore() {
  useConnectionStore.setState({
    ...useConnectionStore.getInitialState(),
    agentBaseUrl: PROFILE.agentBaseUrl,
    profiles: [PROFILE],
    activeProfileId: 'default',
    baseUrl: PROFILE.baseUrl,
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
}

function render() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(createElement(Settings)));
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  return host;
}

async function clickAndWait(host: HTMLElement, label: string) {
  const button = Array.from(host.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === label
  );
  if (!button) throw new Error(`No button "${label}"`);
  act(() => button.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  await act(async () => settle(20));
}

beforeEach(() => {
  ensureDom();
  resetStore();
  globalThis.fetch = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
});

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
  globalThis.fetch = realFetch;
  resetStore();
});

describe('Settings connection test against an address that does not answer', () => {
  test('Test connection names the address and what to check, not the raw browser error', async () => {
    const host = render();
    await clickAndWait(host, 'Test connection');
    expect(host.textContent).toContain(
      "Can't reach Bunqueue at http://127.0.0.1:59999. Check that the server is running and the URL is correct."
    );
    expect(host.textContent).not.toContain('Failed to fetch');
  });

  test('Test agent names the agent address', async () => {
    const host = render();
    await clickAndWait(host, 'Test agent');
    expect(host.textContent).toContain(
      "Can't reach the control agent at http://127.0.0.1:59998. Check that the agent is running and the URL is correct."
    );
  });
});

describe('connectionTestFailure', () => {
  test('maps the network errors of Chromium, Firefox and Safari', () => {
    for (const message of [
      'Failed to fetch',
      'NetworkError when attempting to fetch resource.',
      'Load failed',
    ]) {
      expect(connectionTestFailure('server', 'http://h:1', new TypeError(message))).toBe(
        "Can't reach Bunqueue at http://h:1. Check that the server is running and the URL is correct."
      );
    }
  });

  test('keeps every other message unchanged', () => {
    for (const message of [
      'HTTP 401',
      'Malformed health response',
      'Connection test timed out after 10 seconds.',
    ]) {
      expect(connectionTestFailure('agent', 'http://h:1', new Error(message))).toBe(message);
    }
  });
});
