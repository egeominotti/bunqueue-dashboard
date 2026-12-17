import { describe, expect, test } from 'bun:test';
import type { ProcessManager, ServerConfig, StatusSnapshot } from '../agent/manager';
import { RelayBrokerError } from '../agent/relay/types';
import { createFetchHandler } from '../agent/server';
import { config, fakeRelayRuntime } from './relay-agent.helpers';

function managerWith(status: StatusSnapshot['status'], running: ServerConfig) {
  const snapshot: StatusSnapshot = {
    status,
    generation: 1,
    pid: status === 'running' ? 123 : null,
    startedAt: 1,
    exitCode: null,
    config,
    runningConfig: status === 'running' ? running : null,
  };
  return { getStatus: () => snapshot, getConfig: () => config } as unknown as ProcessManager;
}

describe('Relay inspector through the agent handler', () => {
  test('mounts /relay with the running config and closes the runtime once', async () => {
    const running = { ...config, tcpPort: 7123 };
    const calls: string[] = [];
    let closed = 0;
    const relay = {
      ...fakeRelayRuntime(calls),
      nodes: async (current: ServerConfig, namespace: string) => {
        calls.push(`${namespace}:${current.tcpPort}`);
        return { items: [], page: { start: 0, end: 24, hasMore: false } };
      },
      close: async () => {
        closed += 1;
      },
    };
    const handle = createFetchHandler(
      managerWith('running', running),
      { allowedOrigins: [] },
      undefined,
      undefined,
      undefined,
      undefined,
      relay
    );
    const target = encodeURIComponent(`http://127.0.0.1:${running.httpPort}`);
    const response = await handle(new Request(`http://agent/relay/orders/nodes?target=${target}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      namespace: 'orders',
      nodes: [],
      page: { start: 0, end: 24, hasMore: false },
    });
    expect(calls).toEqual(['orders:7123']);
    await Promise.all([handle.close(), handle.close()]);
    expect(closed).toBe(1);
  });

  test('answers 409 when stopped, 502 on broker refusal and 405 on writes', async () => {
    const calls: string[] = [];
    const relay = {
      ...fakeRelayRuntime(calls),
      counts: async () => {
        throw new RelayBrokerError('Bunqueue refused RelayGetCounts: Unknown command');
      },
    };
    const target = encodeURIComponent('http://127.0.0.1:6790');
    const stopped = createFetchHandler(
      managerWith('stopped', config),
      { allowedOrigins: [] },
      undefined,
      undefined,
      undefined,
      undefined,
      relay
    );
    const refused = await stopped(new Request(`http://agent/relay?target=${target}`));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      ok: false,
      error: 'Start the managed Bunqueue server before using the Relay inspector',
    });
    await stopped.close();

    const live = createFetchHandler(
      managerWith('running', config),
      { allowedOrigins: [] },
      undefined,
      undefined,
      undefined,
      undefined,
      relay
    );
    const broker = await live(new Request(`http://agent/relay/orders/counts?target=${target}`));
    expect(broker.status).toBe(502);
    expect(await broker.json()).toMatchObject({
      ok: false,
      error: expect.stringContaining('Unknown command'),
    });
    const write = await live(
      new Request(`http://agent/relay/orders/retained?target=${target}`, { method: 'POST' })
    );
    expect(write.status).toBe(405);
    expect(calls).toEqual([]);
    await live.close();
  });
});
