import type { ServerConfig } from '../agent/manager';
import type { RelayCommandClient } from '../agent/relay/runtime';
import type { RelayInspectorPort } from '../agent/relay/types';

export const config: ServerConfig = {
  command: 'bunqueue',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: '/tmp/not-used.db',
  extraEnv: {},
};

export const NODE = {
  id: 'node-1',
  info: { name: 'billing', host: null, pid: 4242, version: null },
  registeredAt: 1_000,
  leaseUntil: 31_000,
  lastHeartbeat: 11_000,
  backlog: 3,
  dropped: 1,
  subscriptions: 2,
};

const page = (start: number, end: number) => ({ start, end, hasMore: false });

/** Records every runtime call so route tests can prove what reached Bunqueue. */
export function fakeRelayRuntime(calls: string[]): RelayInspectorPort {
  return {
    overview: async (_config, range) => {
      calls.push(`overview:${range.start}:${range.end}`);
      return {
        namespaces: [
          { namespace: 'orders', counts: { nodes: 1, subscriptions: 2, patterns: 2, retained: 1 } },
        ],
        total: 1,
        page: page(range.start, range.end),
      };
    },
    counts: async (_config, namespace) => {
      calls.push(`counts:${namespace}`);
      return { nodes: 1, subscriptions: 2, patterns: 2, retained: 1 };
    },
    nodes: async (_config, namespace, range) => {
      calls.push(`nodes:${namespace}:${range.start}:${range.end}`);
      return { items: [NODE], page: page(range.start, range.end) };
    },
    subscriptions: async (_config, namespace, filter, range) => {
      calls.push(
        `subscriptions:${namespace}:${JSON.stringify(filter)}:${range.start}:${range.end}`
      );
      return {
        items: [{ nodeId: 'node-1', endpointId: 'ep-1', pattern: 'orders.>' }],
        page: page(range.start, range.end),
      };
    },
    patterns: async (_config, namespace, range) => {
      calls.push(`patterns:${namespace}:${range.start}:${range.end}`);
      return {
        items: [{ pattern: 'orders.>', subscriptions: 1 }],
        page: page(range.start, range.end),
      };
    },
    retained: async (_config, namespace, range) => {
      calls.push(`retained:${namespace}:${range.start}:${range.end}`);
      return {
        items: [
          {
            topic: 'orders.eu.created',
            mid: '000000000001000-000000',
            ts: 1_000,
            expiresAt: 61_000,
            preview: '{"id":1}',
            bytes: 8,
            truncated: false,
          },
        ],
        page: page(range.start, range.end),
      };
    },
    connections: async (_config, namespace, nodeId) => {
      calls.push(`connections:${namespace}:${nodeId}`);
      return [{ address: '127.0.0.1:50000', age: 12, idle: 1 }];
    },
    close: async () => undefined,
  };
}

/** A scripted TCP session: answers each command from `reply` and counts lifecycle calls. */
export function scriptedClient(
  reply: (command: Record<string, unknown>) => unknown,
  sent: Array<Record<string, unknown>>,
  lifecycle = { connected: 0, closed: 0 }
): RelayCommandClient {
  return {
    connect: async () => {
      lifecycle.connected += 1;
    },
    send: async (command) => {
      sent.push(command);
      return reply(command) as Record<string, unknown>;
    },
    close: () => {
      lifecycle.closed += 1;
    },
  };
}

export const data = (payload: unknown) => ({ ok: true, data: payload, reqId: '1' });

export function get(path: string): Request {
  return new Request(`http://agent${path}`);
}
