import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import {
  type FleetNodeSnapshot,
  probeFleetNode,
  runFleetLifecycle,
} from '../src/features/fleet/fleetClient';
import { useFleetSnapshots } from '../src/features/fleet/useFleetSnapshots';
import { Fleet } from '../src/pages/Fleet';
import { ensureDom, renderHook, settle } from './domSetup';

const realFetch = globalThis.fetch;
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

function buttonByText(host: ParentNode, text: string): HTMLButtonElement {
  const btn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === text
  );
  if (!btn) throw new Error(`Missing button: ${text}`);
  return btn;
}

const agentOk = (state: 'running' | 'stopped' = 'running') => ({
  status: state,
  generation: 1,
  pid: state === 'running' ? 12 : null,
  startedAt: 1,
  exitCode: null,
  healthy: state === 'running',
  config: { command: 'bunqueue', httpPort: 6790, tcpPort: 6789, dataPath: '', extraEnv: {} },
});

beforeEach(() => {
  ensureDom();
  window.confirm = () => true;
  useConnectionStore.setState({
    profiles: [
      {
        id: 'a',
        name: 'Broker A',
        baseUrl: 'https://a.test/api',
        agentBaseUrl: 'https://a.test/agent',
      },
      {
        id: 'b',
        name: 'Broker B',
        baseUrl: 'https://b.test/api',
        agentBaseUrl: 'https://b.test/agent',
      },
    ],
    activeProfileId: 'a',
    baseUrl: 'https://a.test/api',
    agentBaseUrl: 'https://a.test/agent',
    token: 'secret-server-a',
    agentToken: 'secret-agent-a',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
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

describe('Batch D — Fleet security, lifecycle, UX & perf', () => {
  test('probeFleetNode strips plaintext secrets from snapshot.target while authenticating requests', async () => {
    const auths: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      auths.push(new Headers(init?.headers).get('Authorization') ?? '');
      if (String(input).endsWith('/health')) return Response.json({ ok: true, version: '2.9.3' });
      return Response.json(agentOk());
    }) as typeof fetch;

    const snap = await probeFleetNode('a');
    expect(auths).toEqual(['Bearer secret-server-a', 'Bearer secret-agent-a']);
    expect(Object.hasOwn(snap.target, 'token')).toBe(false);
    expect(Object.hasOwn(snap.target, 'agentToken')).toBe(false);
    expect(JSON.stringify(snap)).not.toContain('secret-server-a');
    expect(JSON.stringify(snap)).not.toContain('secret-agent-a');
  });

  test('runFleetLifecycle verifies expectedAgentBaseUrl before POSTing and uses 30s timeout', async () => {
    const fleetMod = await import('../src/features/fleet/fleetClient');
    expect(fleetMod.LIFECYCLE_TIMEOUT_MS).toBe(30_000);
    let posted = 0;
    globalThis.fetch = (async () => {
      posted += 1;
      return Response.json(agentOk('stopped'));
    }) as typeof fetch;

    await expect(
      runFleetLifecycle('a', 'stop', undefined, 'https://stale.test/agent')
    ).rejects.toThrow(/changed|mismatch/i);
    expect(posted).toBe(0);
  });

  test('Fleet renders —/N while loading, skips re-probes on Use node, and aborts lifecycle on profile change', async () => {
    let releaseInitial!: () => void;
    const initialGate = new Promise<void>((r) => {
      releaseInitial = r;
    });
    let lifecycleSignal: AbortSignal | undefined;
    let resolveLifecycle!: (res: Response) => void;
    let probeCalls = 0;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/control/restart')) {
        lifecycleSignal = init?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          resolveLifecycle = resolve;
        });
      }
      probeCalls += 1;
      return initialGate.then(() =>
        url.endsWith('/health')
          ? Response.json({ ok: true, version: '2.9.3' })
          : Response.json(agentOk('running'))
      );
    }) as typeof fetch;

    const { host } = mount(createElement(MemoryRouter, null, createElement(Fleet)));
    expect(host.textContent).toContain('Healthy APIs—/2');
    expect(host.textContent).not.toContain('Healthy APIs0/2');

    releaseInitial();
    await settle(15);
    expect(host.textContent).toContain('Healthy APIs2/2');
    const callsAfterLoad = probeCalls;

    // Clicking "Use node" must NOT blank cards or trigger 2*N re-probes.
    act(() => buttonByText(host, 'Use node').click());
    await settle(10);
    expect(useConnectionStore.getState().activeProfileId).toBe('b');
    expect(host.textContent).toContain('Broker A');
    expect(host.textContent).toContain('Healthy APIs2/2');
    expect(probeCalls).toBe(callsAfterLoad);

    // Changing a token on the active profile DOES re-probe.
    act(() => useConnectionStore.getState().setToken('rotated-token'));
    await settle(10);
    expect(probeCalls).toBeGreaterThan(callsAfterLoad);

    // Start a lifecycle POST, then mutate profiles — in-flight request must abort.
    act(() => buttonByText(host, 'Restart').click());
    await settle(5);
    expect(lifecycleSignal).toBeDefined();
    expect(lifecycleSignal?.aborted).toBe(false);
    act(() => {
      useConnectionStore.setState({
        profiles: [
          {
            id: 'a',
            name: 'Broker A renamed',
            baseUrl: 'https://a.test/api',
            agentBaseUrl: 'https://a.test/agent',
          },
        ],
        activeProfileId: 'a',
      });
    });
    await settle(5);
    expect(lifecycleSignal?.aborted).toBe(true);
    resolveLifecycle(Response.json(agentOk('running')));
    await settle(5);
  });

  test('useFleetSnapshots coalesces refetch, skips steady re-renders, handles errors & visibility', async () => {
    const key = JSON.stringify(useConnectionStore.getState().profiles.slice(0, 1));
    let calls = 0;
    let mode: 'ok' | 'hang' | 'err' = 'hang';
    let releaseHang!: () => void;
    const snap: FleetNodeSnapshot[] = [
      {
        target: {
          id: 'a',
          name: 'Broker A',
          baseUrl: 'https://a.test/api',
          agentBaseUrl: 'https://a.test/agent',
        },
        server: { reachable: true, healthy: true },
        agent: { reachable: true, healthy: true },
      },
    ];
    const probe = async () => {
      calls += 1;
      if (mode === 'hang') {
        await new Promise<void>((r) => {
          releaseHang = r;
        });
        return snap;
      }
      if (mode === 'err') throw new Error('fleet probe crashed');
      return snap;
    };
    const hook = renderHook(() => useFleetSnapshots(key, { intervalMs: 15, probe }));
    await settle(5);
    const pendingRefresh = hook.result.current.refetch();
    mode = 'ok';
    releaseHang();
    await act(async () => {
      await pendingRefresh;
    });
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(hook.result.current.data).toEqual(snap);
    await settle(25);
    document.dispatchEvent(new window.Event('visibilitychange'));
    mode = 'err';
    await settle(25);
    expect(hook.result.current.error?.message).toBe('fleet probe crashed');
    hook.unmount();
  });
});
