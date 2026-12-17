import { describe, expect, test } from 'bun:test';
import { routeRelayRequest } from '../agent/relay/routes';
import { RelayBrokerError, RelayInspectorUnavailableError } from '../agent/relay/types';
import { errorStatus } from '../agent/server/errors';
import type { ManagedRuntimeAdmission } from '../agent/server/managedRuntime';
import { config, fakeRelayRuntime, get } from './relay-agent.helpers';

const route = (path: string, runtime = fakeRelayRuntime([]), running = true, method = 'GET') =>
  routeRelayRequest(
    new Request(`http://agent${path}`, { method }),
    new URL(`http://agent${path}`).pathname,
    method,
    config,
    runtime,
    running
  );

describe('Relay inspector agent routes', () => {
  test('routes every read to the runtime with validated namespace, filter and page', async () => {
    const calls: string[] = [];
    const runtime = fakeRelayRuntime(calls);
    const overview = await route('/relay?target=%2Fapi', runtime);
    expect(overview).toEqual({
      status: 200,
      body: {
        ok: true,
        namespaces: [
          { namespace: 'orders', counts: { nodes: 1, subscriptions: 2, patterns: 2, retained: 1 } },
        ],
        total: 1,
        page: { start: 0, end: 24, hasMore: false },
      },
    });
    expect((await route('/relay/orders/counts?target=%2Fapi', runtime))?.body).toMatchObject({
      ok: true,
      namespace: 'orders',
      counts: { nodes: 1 },
    });
    expect(
      (await route('/relay/orders/nodes?target=%2Fapi&start=25&end=49', runtime))?.body
    ).toMatchObject({ ok: true, namespace: 'orders', nodes: [{ id: 'node-1' }] });
    expect(
      (await route('/relay/orders/subscriptions?target=%2Fapi&nodeId=node-1', runtime))?.body
    ).toMatchObject({
      ok: true,
      filter: { nodeId: 'node-1' },
      subscriptions: [{ endpointId: 'ep-1' }],
    });
    await route('/relay/orders/subscriptions?target=%2Fapi&pattern=orders.*.created', runtime);
    expect((await route('/relay/orders/subscriptions?target=%2Fapi', runtime))?.body).toMatchObject(
      { filter: null }
    );
    expect(
      (await route('/relay/orders/patterns?target=%2Fapi&end=99', runtime))?.body
    ).toMatchObject({ patterns: [{ pattern: 'orders.>', subscriptions: 1 }] });
    expect((await route('/relay/orders/retained?target=%2Fapi', runtime))?.body).toMatchObject({
      previewChars: 1024,
      retained: [{ topic: 'orders.eu.created', truncated: false }],
    });
    expect(
      (await route('/relay/team%20a%2Fb/connections?target=%2Fapi&nodeId=node-1', runtime))?.body
    ).toMatchObject({ namespace: 'team a/b', nodeId: 'node-1', connections: [{ idle: 1 }] });
    expect(calls).toEqual([
      'overview:0:24',
      'counts:orders',
      'nodes:orders:25:49',
      'subscriptions:orders:{"nodeId":"node-1"}:0:24',
      'subscriptions:orders:{"pattern":"orders.*.created"}:0:24',
      'subscriptions:orders:undefined:0:24',
      'patterns:orders:0:99',
      'retained:orders:0:24',
      'connections:team a/b:node-1',
    ]);
  });

  test('fails closed before the runtime on target, query, namespace and stopped server', async () => {
    const calls: string[] = [];
    const runtime = fakeRelayRuntime(calls);
    const attempts = [
      '/relay?target=https%3A%2F%2Fevil.test',
      '/relay',
      '/relay?target=%2Fapi&extra=1',
      '/relay?target=%2Fapi&target=%2Fapi',
      '/relay?target=%2Fapi&start=-1',
      '/relay?target=%2Fapi&start=1.5',
      '/relay?target=%2Fapi&start=10&end=9',
      '/relay?target=%2Fapi&start=0&end=100',
      '/relay?target=%2Fapi&start=1000001',
      '/relay/%20/nodes?target=%2Fapi',
      `/relay/${'n'.repeat(257)}/nodes?target=%2Fapi`,
      '/relay/a%01b/nodes?target=%2Fapi',
      '/relay/%E0%A4%A/nodes?target=%2Fapi',
      '/relay/orders/connections?target=%2Fapi',
      '/relay/orders/subscriptions?target=%2Fapi&nodeId=a&pattern=b',
      '/relay/orders/subscriptions?target=%2Fapi&pattern=orders.>.x',
      '/relay/orders/subscriptions?target=%2Fapi&pattern=or*ders',
      '/relay/orders/subscriptions?target=%2Fapi&pattern=.orders',
      '/relay/orders/subscriptions?target=%2Fapi&pattern=a%20b',
      '/relay/orders/subscriptions?target=%2Fapi&pattern=a..b',
      '/relay/orders/nodes?target=%2Fapi&nodeId=x',
    ].map((path) => route(path, runtime));
    attempts.push(route('/relay/orders/nodes?target=%2Fapi', runtime, false));
    const settled = await Promise.allSettled(attempts);
    expect(settled.map((entry) => entry.status)).toEqual(settled.map(() => 'rejected'));
    expect(calls).toEqual([]);
    const stopped = settled.at(-1) as PromiseRejectedResult;
    expect(stopped.reason).toBeInstanceOf(RelayInspectorUnavailableError);
    expect(errorStatus(stopped.reason)).toBe(409);
  });

  test('refuses writes and unknown Relay routes, and ignores other paths', async () => {
    const calls: string[] = [];
    const runtime = fakeRelayRuntime(calls);
    for (const path of ['/relay', '/relay/orders/retained', '/relay/orders/nodes']) {
      const refused = await route(`${path}?target=%2Fapi`, runtime, true, 'POST');
      expect(refused?.status).toBe(405);
    }
    expect((await route('/relay/orders/publish?target=%2Fapi', runtime))?.status).toBe(404);
    expect((await route('/relay/orders?target=%2Fapi', runtime))?.status).toBe(404);
    expect(await route('/queues?target=%2Fapi', runtime)).toBeNull();
    expect(calls).toEqual([]);
  });

  test('re-checks the pinned target and running state inside the admission lease', async () => {
    const calls: string[] = [];
    const runtime = fakeRelayRuntime(calls);
    const moved: ManagedRuntimeAdmission = (operation) =>
      operation({ config: { ...config, httpPort: 7000 }, running: true });
    const stopped: ManagedRuntimeAdmission = (operation) => operation({ config, running: false });
    const request = (admission: ManagedRuntimeAdmission) =>
      routeRelayRequest(
        get('/relay/orders/nodes?target=http%3A%2F%2F127.0.0.1%3A6790'),
        '/relay/orders/nodes',
        'GET',
        config,
        runtime,
        true,
        admission
      );
    await expect(request(moved)).rejects.toThrow('does not match the agent-managed');
    await expect(request(stopped)).rejects.toBeInstanceOf(RelayInspectorUnavailableError);
    const live: ManagedRuntimeAdmission = (operation) => operation({ config, running: true });
    expect((await request(live))?.status).toBe(200);
    expect(calls).toEqual(['nodes:orders:0:24']);
  });

  test('maps Relay failures to explicit HTTP statuses', () => {
    expect(errorStatus(new RelayBrokerError('Bunqueue refused RelayGetNodes: x'))).toBe(502);
    expect(
      errorStatus(new RelayInspectorUnavailableError('Relay inspector runtime is closed'))
    ).toBe(503);
  });
});
