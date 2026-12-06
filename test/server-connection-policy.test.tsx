import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { sanitizePersistedState } from '../src/components/dashboard/stores/connectionProfiles';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import {
  applyServerConnectionConfig,
  DIRECT_BROKER_ERROR,
  directTargetError,
  isSameOriginTarget,
  loadServerConnectionConfig,
  managedProfileId,
  parseServerConnectionConfig,
  serverConfigUrl,
  useServerConnectionPolicy,
} from '../src/components/dashboard/stores/serverConnectionPolicy';
import { isReadOnlyDashboard, setReadOnlyDashboardForTests } from '../src/lib/governance';
import { ConnectionProfilesCard } from '../src/pages/settings/ConnectionProfilesCard';
import { ensureDom } from './domSetup';

ensureDom();
// Every test file shares one process: restore the exact connection this file found.
const initialConnection = useConnectionStore.getState();
const cleanups: Array<() => void> = [];

const own = { id: 'default', name: 'Local Bunqueue', baseUrl: '/api', agentBaseUrl: '/agent' };
const config = (over: Record<string, unknown> = {}) => ({
  ok: true,
  readOnly: false,
  directBrokers: false,
  brokers: [
    { id: 'eu', baseUrl: '/brokers/eu' },
    { id: 'us', baseUrl: '/brokers/us' },
  ],
  ...over,
});

beforeEach(() => {
  useConnectionStore.setState({
    profiles: [own],
    activeProfileId: 'default',
    baseUrl: '/api',
    agentBaseUrl: '/agent',
    token: 'tok',
    agentToken: '',
  });
  useServerConnectionPolicy.setState({ directBrokers: true });
  setReadOnlyDashboardForTests(null);
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  useConnectionStore.setState(initialConnection, true);
  useServerConnectionPolicy.setState({ directBrokers: true });
  setReadOnlyDashboardForTests(null);
});

describe('server connection config', () => {
  test('accepts only same-origin broker paths with valid, unique ids', () => {
    const parsed = parseServerConnectionConfig(
      config({
        brokers: [
          { id: 'eu', baseUrl: '/brokers/eu' },
          { id: 'eu', baseUrl: '/brokers/eu2' },
          { id: 'evil', baseUrl: 'https://evil.example' },
          { id: 'BAD', baseUrl: '/brokers/BAD' },
          null,
        ],
      })
    );
    expect(parsed).toEqual({
      readOnly: false,
      directBrokers: false,
      brokers: [{ id: 'eu', baseUrl: '/brokers/eu' }],
    });
    expect(parseServerConnectionConfig({ ok: false, brokers: [] })).toBeNull();
    expect(parseServerConnectionConfig('nope')).toBeNull();
    expect(parseServerConnectionConfig({ ok: true, brokers: [] })?.directBrokers).toBe(true);
  });

  test('adds server-managed profiles, keeps the active one and the names users chose', () => {
    applyServerConnectionConfig(parseServerConnectionConfig(config())!);
    let state = useConnectionStore.getState();
    expect(state.profiles.map((profile) => profile.id)).toEqual([
      'default',
      managedProfileId('eu'),
      managedProfileId('us'),
    ]);
    expect(state.profiles[1]).toMatchObject({ name: 'eu', baseUrl: '/brokers/eu', managed: true });
    expect(state.activeProfileId).toBe('default');
    expect(state.token).toBe('tok');

    state.activateProfile('broker-us');
    state.saveConnection({ name: 'US East', baseUrl: '/brokers/us', token: '', agentToken: '' });
    applyServerConnectionConfig(parseServerConnectionConfig(config())!);
    state = useConnectionStore.getState();
    expect(state.activeProfileId).toBe('broker-us');
    expect(state.profiles.find((p) => p.id === 'broker-us')?.name).toBe('US East');
  });

  test('drops brokers the server no longer lists and moves off a removed active one', () => {
    applyServerConnectionConfig(parseServerConnectionConfig(config())!);
    useConnectionStore.getState().activateProfile('broker-eu');
    applyServerConnectionConfig(
      parseServerConnectionConfig(config({ brokers: [{ id: 'us', baseUrl: '/brokers/us' }] }))!
    );
    const state = useConnectionStore.getState();
    expect(state.profiles.map((profile) => profile.id)).toEqual(['default', 'broker-us']);
    expect(state.activeProfileId).toBe('default');
    expect(state.baseUrl).toBe('/api');
    expect(state.token).toBe('');
  });

  test('managed profiles survive persistence but only as same-origin paths', () => {
    const persisted = sanitizePersistedState(
      {
        profiles: [
          {
            id: 'broker-eu',
            name: 'eu',
            baseUrl: '/brokers/eu',
            agentBaseUrl: '/agent',
            managed: true,
          },
          {
            id: 'x',
            name: 'x',
            baseUrl: 'https://x.example',
            agentBaseUrl: '/agent',
            managed: true,
          },
        ],
      },
      { baseUrl: '/api', agentBaseUrl: '/agent', refreshMs: 3000 },
      () => 3000
    );
    expect(persisted.profiles[0].managed).toBe(true);
    expect(persisted.profiles[1].managed).toBeUndefined();
  });

  test('read-only servers mark every base they proxy', () => {
    applyServerConnectionConfig(parseServerConnectionConfig(config({ readOnly: true }))!);
    expect(isReadOnlyDashboard('/brokers/eu')).toBe(true);
    expect(isReadOnlyDashboard('/elsewhere')).toBe(false);
  });

  test('restricted mode refuses cross-origin targets only', () => {
    expect(directTargetError('https://other.example')).toBeNull();
    useServerConnectionPolicy.setState({ directBrokers: false });
    expect(directTargetError('https://other.example')).toBe(DIRECT_BROKER_ERROR);
    expect(directTargetError('/brokers/eu')).toBeNull();
    expect(isSameOriginTarget('http://dash.test/api', 'http://dash.test')).toBe(true);
    expect(isSameOriginTarget('http://dash.test:81/api', 'http://dash.test')).toBe(false);
    expect(isSameOriginTarget('not a url', 'http://dash.test')).toBe(false);
  });

  test('loads /-/config and ignores missing or non-JSON answers', async () => {
    expect(serverConfigUrl()).toEndWith('/-/config');
    const html = async () => new Response('<html>', { headers: { 'content-type': 'text/html' } });
    expect(
      await loadServerConnectionConfig(html as unknown as typeof fetch, '/-/config')
    ).toBeNull();
    const failing = async () => {
      throw new Error('offline');
    };
    expect(
      await loadServerConnectionConfig(failing as unknown as typeof fetch, '/-/config')
    ).toBeNull();
    const ok = async () => Response.json(config());
    const loaded = await loadServerConnectionConfig(ok as unknown as typeof fetch, '/-/config');
    expect(loaded?.brokers).toHaveLength(2);
    expect(useServerConnectionPolicy.getState().directBrokers).toBe(false);
    expect(useConnectionStore.getState().profiles).toHaveLength(3);
  });
});

describe('fleet connections card with server-managed brokers', () => {
  function mount() {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(createElement(ConnectionProfilesCard)));
    cleanups.push(() => {
      act(() => root.unmount());
      host.remove();
    });
    return host;
  }
  const button = (host: HTMLElement, text: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;

  test('locks the URLs of managed nodes and explains restricted connections', () => {
    applyServerConnectionConfig(parseServerConnectionConfig(config())!);
    act(() => {
      useConnectionStore.getState().activateProfile('broker-eu');
    });
    const host = mount();
    expect(host.textContent).toContain('eu (server)');
    expect(host.textContent).toContain('connects only through its own server');
    expect(host.textContent).toContain('Managed by the dashboard server');
    const serverUrl = host.querySelector<HTMLInputElement>('input[name="server-url"]')!;
    expect(serverUrl.readOnly).toBe(true);
    expect(button(host, 'Remove').disabled).toBe(true);
    expect(button(host, 'Add node').disabled).toBe(true);
  });

  test('refuses to save a direct broker URL in restricted mode', () => {
    useServerConnectionPolicy.setState({ directBrokers: false });
    const host = mount();
    const serverUrl = host.querySelector<HTMLInputElement>('input[name="server-url"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
        serverUrl,
        'https://elsewhere.example'
      );
      const key = Object.getOwnPropertyNames(serverUrl).find((k) => k.startsWith('__reactProps$'))!;
      const props = (serverUrl as unknown as Record<string, { onChange?: (e: unknown) => void }>)[
        key
      ];
      props?.onChange?.({ target: serverUrl, currentTarget: serverUrl });
    });
    act(() => {
      button(host, 'Save').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('#server-url-error')?.textContent).toBe(DIRECT_BROKER_ERROR);
    expect(useConnectionStore.getState().baseUrl).toBe('/api');
  });
});
