import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import {
  bqRelayRepository,
  parseOverview,
} from '../src/features/relay/infrastructure/bqRelayRepository';

const realFetch = globalThis.fetch;
const PAGE = { start: 0, end: 24, hasMore: false };
const NODE = {
  id: 'node-1',
  info: { name: 'billing', host: null, pid: 7, version: null },
  registeredAt: 1,
  leaseUntil: 2,
  lastHeartbeat: null,
  backlog: 0,
  dropped: 3,
  subscriptions: 1,
};

function serve(body: (path: string) => unknown, seen: string[]) {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    seen.push(`${request.method} ${url.pathname}${url.search}`);
    return Response.json(body(url.pathname));
  }) as typeof fetch;
}

describe('Relay client adapter', () => {
  beforeEach(() => {
    useConnectionStore.setState({
      baseUrl: 'http://server.test',
      agentBaseUrl: 'http://agent.test',
      token: '',
      agentToken: '',
    });
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '' });
  });

  test('pins every read-only request to the selected server and validates each answer', async () => {
    const seen: string[] = [];
    serve((path) => {
      if (path === '/relay') {
        return {
          ok: true,
          namespaces: [
            {
              namespace: 'orders',
              counts: { nodes: 1, subscriptions: 1, patterns: 1, retained: 0 },
            },
          ],
          total: 1,
          page: PAGE,
        };
      }
      const namespace = 'team a/b';
      if (path.endsWith('/nodes')) return { ok: true, namespace, nodes: [NODE], page: PAGE };
      if (path.endsWith('/subscriptions')) {
        return {
          ok: true,
          namespace,
          filter: { pattern: 'orders.>' },
          subscriptions: [{ nodeId: 'node-1', endpointId: 'ep-1', pattern: 'orders.>' }],
          page: PAGE,
        };
      }
      if (path.endsWith('/patterns')) {
        return {
          ok: true,
          namespace,
          patterns: [{ pattern: 'orders.>', subscriptions: 1 }],
          page: PAGE,
        };
      }
      if (path.endsWith('/retained')) {
        return {
          ok: true,
          namespace,
          previewChars: 1024,
          retained: [
            {
              topic: 'orders.eu.created',
              mid: 'm-1',
              ts: 1,
              expiresAt: 2,
              preview: '{"id":1}',
              bytes: 8,
              truncated: false,
            },
          ],
          page: PAGE,
        };
      }
      return {
        ok: true,
        namespace,
        nodeId: 'node-1',
        connections: [{ address: '127.0.0.1:5', age: 1, idle: 0 }],
      };
    }, seen);

    expect((await bqRelayRepository.overview(0, 24)).namespaces[0].namespace).toBe('orders');
    expect((await bqRelayRepository.nodes('team a/b', 25, 49)).items).toEqual([NODE]);
    expect(
      (await bqRelayRepository.subscriptions('team a/b', { pattern: 'orders.>' }, 0, 24)).items
    ).toHaveLength(1);
    expect((await bqRelayRepository.patterns('team a/b', 0, 24)).items[0].subscriptions).toBe(1);
    expect((await bqRelayRepository.retained('team a/b', 0, 24)).previewChars).toBe(1024);
    expect(await bqRelayRepository.connections('team a/b', 'node-1')).toEqual([
      { address: '127.0.0.1:5', age: 1, idle: 0 },
    ]);
    expect(seen).toEqual([
      'GET /relay?target=http%3A%2F%2Fserver.test&start=0&end=24',
      'GET /relay/team%20a%2Fb/nodes?target=http%3A%2F%2Fserver.test&start=25&end=49',
      'GET /relay/team%20a%2Fb/subscriptions?target=http%3A%2F%2Fserver.test&pattern=orders.%3E&start=0&end=24',
      'GET /relay/team%20a%2Fb/patterns?target=http%3A%2F%2Fserver.test&start=0&end=24',
      'GET /relay/team%20a%2Fb/retained?target=http%3A%2F%2Fserver.test&start=0&end=24',
      'GET /relay/team%20a%2Fb/connections?target=http%3A%2F%2Fserver.test&nodeId=node-1',
    ]);
  });

  test('refuses traversal namespaces before any request', async () => {
    const seen: string[] = [];
    serve(() => ({ ok: true }), seen);
    await expect(bqRelayRepository.nodes('..', 0, 24)).rejects.toThrow('path traversal');
    await expect(bqRelayRepository.retained('.', 0, 24)).rejects.toThrow('path traversal');
    expect(seen).toEqual([]);
  });

  test('rejects malformed, mismatched and oversized answers', async () => {
    const replies: unknown[] = [
      { ok: true, namespace: 'other', nodes: [], page: PAGE },
      { ok: true, namespace: 'o', nodes: [{ ...NODE, lastHeartbeat: -1 }], page: PAGE },
      { ok: true, namespace: 'o', nodes: [{ ...NODE, info: { pid: 'x' } }], page: PAGE },
      { ok: true, namespace: 'o', nodes: [NODE, NODE], page: { start: 0, end: 0, hasMore: false } },
      { ok: true, namespace: 'o', nodes: [], page: { start: 0, end: 100, hasMore: false } },
      { ok: true, namespace: 'o', retained: [], page: PAGE, previewChars: 0 },
      { ok: true, namespace: 'o', patterns: [{ pattern: '', subscriptions: 1 }], page: PAGE },
      { ok: true, namespace: 'o', nodeId: 'other', connections: [] },
      { ok: true, namespace: 'o', subscriptions: [{ nodeId: 'n' }], page: PAGE },
    ];
    serve(() => replies.shift(), []);
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(bqRelayRepository.nodes('o', 0, 24)).rejects.toThrow('Malformed Relay nodes');
    }
    await expect(bqRelayRepository.retained('o', 0, 24)).rejects.toThrow('Malformed');
    await expect(bqRelayRepository.patterns('o', 0, 24)).rejects.toThrow('Malformed');
    await expect(bqRelayRepository.connections('o', 'n')).rejects.toThrow('Malformed');
    await expect(bqRelayRepository.subscriptions('o', undefined, 0, 24)).rejects.toThrow(
      'Malformed'
    );

    const counts = { nodes: 1, subscriptions: 1, patterns: 1, retained: 1 };
    expect(() =>
      parseOverview({
        ok: true,
        namespaces: [
          { namespace: 'a', counts },
          { namespace: 'a', counts },
        ],
        total: 2,
        page: PAGE,
      })
    ).toThrow('Malformed Relay namespaces');
    expect(() =>
      parseOverview({
        ok: true,
        namespaces: [{ namespace: 'a', counts: {} }],
        total: 1,
        page: PAGE,
      })
    ).toThrow('Malformed');
    expect(() => parseOverview({ ok: true, namespaces: [], total: -1, page: PAGE })).toThrow();
    expect(() => parseOverview({ ok: false })).toThrow();
  });
});
