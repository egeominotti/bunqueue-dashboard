import { describe, expect, test } from 'bun:test';
import { RelayInspectorRuntime } from '../agent/relay/runtime';
import { RELAY_RETAINED_PREVIEW_CHARS, RelayBrokerError } from '../agent/relay/types';
import { config, data, scriptedClient } from './relay-agent.helpers';

const rawNode = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  info: { name: 'billing', pid: 7 },
  registeredAt: 1,
  leaseUntil: 2,
  backlog: 0,
  dropped: 0,
  subscriptions: 1,
  ...extra,
});

function runtimeFor(reply: (command: Record<string, unknown>) => unknown) {
  const sent: Array<Record<string, unknown>> = [];
  const lifecycle = { connected: 0, closed: 0 };
  const runtime = new RelayInspectorRuntime(() => scriptedClient(reply, sent, lifecycle));
  return { runtime, sent, lifecycle };
}

describe('Relay inspector runtime', () => {
  test('sends raw read-only commands and pages one row past the end for hasMore', async () => {
    const { runtime, sent, lifecycle } = runtimeFor((command) => {
      switch (command.cmd) {
        case 'RelayGetNamespaces':
          return data({ namespaces: ['audit', 'orders', 'payments'] });
        case 'RelayGetCounts':
          return data({ nodes: 2, subscriptions: 3, patterns: 2, retained: 1 });
        case 'RelayGetNodes':
          return data({ nodes: [rawNode('a', { lastHeartbeat: 5 }), rawNode('b')] });
        case 'RelayGetSubscriptions':
          return data({
            subscriptions: [{ nodeId: 'a', endpointId: 'ep-1', pattern: 'orders.>' }],
          });
        case 'RelayGetPatterns':
          return data({ patterns: [{ pattern: 'orders.*', subscriptions: 2 }] });
        case 'RelayGetRetained':
          return data({
            retained: [
              { topic: 'orders.big', mid: 'm-1', ts: 1, expiresAt: 9, data: 'x'.repeat(5000) },
            ],
          });
        default:
          return data({ connections: [{ address: '127.0.0.1:5000', age: 3, idle: 0 }] });
      }
    });
    const overview = await runtime.overview(config, { start: 1, end: 1 });
    expect(overview).toEqual({
      namespaces: [
        { namespace: 'orders', counts: { nodes: 2, subscriptions: 3, patterns: 2, retained: 1 } },
      ],
      total: 3,
      page: { start: 1, end: 1, hasMore: true },
    });
    const nodes = await runtime.nodes(config, 'orders', { start: 0, end: 0 });
    expect(nodes.page).toEqual({ start: 0, end: 0, hasMore: true });
    expect(nodes.items).toEqual([
      {
        id: 'a',
        info: { name: 'billing', host: null, pid: 7, version: null },
        registeredAt: 1,
        leaseUntil: 2,
        lastHeartbeat: 5,
        backlog: 0,
        dropped: 0,
        subscriptions: 1,
      },
    ]);
    const subscriptions = await runtime.subscriptions(
      config,
      'orders',
      { nodeId: 'a' },
      { start: 0, end: 24 }
    );
    expect(subscriptions.page.hasMore).toBe(false);
    await runtime.subscriptions(config, 'orders', undefined, { start: 0, end: 24 });
    expect((await runtime.patterns(config, 'orders', { start: 0, end: 9 })).items).toHaveLength(1);
    const retained = await runtime.retained(config, 'orders', { start: 0, end: 24 });
    expect(retained.items[0]).toMatchObject({ bytes: 5000, truncated: true });
    expect(retained.items[0].preview).toHaveLength(RELAY_RETAINED_PREVIEW_CHARS);
    expect(await runtime.connections(config, 'orders', 'a')).toEqual([
      { address: '127.0.0.1:5000', age: 3, idle: 0 },
    ]);
    expect(await runtime.counts(config, 'orders')).toMatchObject({ nodes: 2 });
    expect(sent).toEqual([
      { cmd: 'RelayGetNamespaces' },
      { cmd: 'RelayGetCounts', namespace: 'orders' },
      { cmd: 'RelayGetNodes', namespace: 'orders', start: 0, end: 1 },
      {
        cmd: 'RelayGetSubscriptions',
        namespace: 'orders',
        filter: { nodeId: 'a' },
        start: 0,
        end: 25,
      },
      { cmd: 'RelayGetSubscriptions', namespace: 'orders', start: 0, end: 25 },
      { cmd: 'RelayGetPatterns', namespace: 'orders', start: 0, end: 10 },
      { cmd: 'RelayGetRetained', namespace: 'orders', start: 0, end: 25 },
      { cmd: 'RelayGetNodeConnections', namespace: 'orders', nodeId: 'a' },
      { cmd: 'RelayGetCounts', namespace: 'orders' },
    ]);
    expect(
      sent.some((command) => /Register|Heartbeat|Publish|Delete|Sweep/.test(String(command.cmd)))
    ).toBe(false);
    expect(lifecycle).toEqual({ connected: 8, closed: 8 });
  });

  test('refuses broker errors and malformed replies and still closes the session', async () => {
    const replies: unknown[] = [
      { ok: false, error: 'Invalid relay identifier (-5): namespace', relayErrorCode: -5 },
      { ok: true },
      data({ nodes: 'nope' }),
      data({ nodes: [rawNode('a', { leaseUntil: -1 })] }),
      data({ nodes: [rawNode('a', { info: { name: 42 } })] }),
      data({ nodes: [rawNode('a', { info: { pid: 1.5 } })] }),
      data({ nodes: [rawNode('a', { info: null })] }),
      data({ nodes: [rawNode('a\u0001b')] }),
      data({ nodes: Array.from({ length: 3 }, (_, index) => rawNode(`n${index}`)) }),
      null,
    ];
    const { runtime, lifecycle } = runtimeFor(() => replies.shift());
    for (let index = 0; index < 10; index++) {
      await expect(runtime.nodes(config, 'orders', { start: 0, end: 0 })).rejects.toBeInstanceOf(
        RelayBrokerError
      );
    }
    expect(lifecycle).toEqual({ connected: 10, closed: 10 });

    const malformed = [data({ namespaces: ['a', 'a'] }), data({ namespaces: [''] })];
    const names = runtimeFor(() => malformed.shift());
    await expect(names.runtime.overview(config, { start: 0, end: 9 })).rejects.toThrow('malformed');
    await expect(names.runtime.overview(config, { start: 0, end: 9 })).rejects.toThrow('malformed');

    const counts = [
      data({ nodes: 1, subscriptions: 1, patterns: 2, retained: 0 }),
      data({ nodes: 1, subscriptions: 1, patterns: 1 }),
    ];
    const countRuntime = runtimeFor(() => counts.shift());
    await expect(countRuntime.runtime.counts(config, 'o')).rejects.toThrow('malformed');
    await expect(countRuntime.runtime.counts(config, 'o')).rejects.toThrow('malformed');

    const lists = [
      data({ subscriptions: [{ nodeId: 'a', endpointId: 'e', pattern: 'a.>.b' }] }),
      data({ patterns: [{ pattern: 'a', subscriptions: 0 }] }),
      data({ retained: [{ topic: 'a.*', mid: 'm', ts: 1, expiresAt: 2, data: '' }] }),
      data({ retained: [{ topic: 'a', mid: 'm', ts: 1, expiresAt: 2, data: 7 }] }),
      data({ connections: [{ address: '', age: 0, idle: 0 }] }),
    ];
    const listRuntime = runtimeFor(() => lists.shift());
    const range = { start: 0, end: 9 };
    await expect(
      listRuntime.runtime.subscriptions(config, 'o', undefined, range)
    ).rejects.toThrow();
    await expect(listRuntime.runtime.patterns(config, 'o', range)).rejects.toThrow();
    await expect(listRuntime.runtime.retained(config, 'o', range)).rejects.toThrow();
    await expect(listRuntime.runtime.retained(config, 'o', range)).rejects.toThrow();
    await expect(listRuntime.runtime.connections(config, 'o', 'n')).rejects.toThrow();
  });

  test('reports an unreachable TCP port as a broker error and closes the client', async () => {
    let closed = 0;
    const runtime = new RelayInspectorRuntime(() => ({
      connect: async () => {
        throw new Error('Failed to connect to 127.0.0.1:6789');
      },
      send: async () => ({}),
      close: () => {
        closed += 1;
      },
    }));
    await expect(runtime.counts(config, 'orders')).rejects.toThrow(
      'Could not open a TCP session to the managed Bunqueue server: Failed to connect'
    );
    expect(closed).toBe(1);
  });

  test('serializes sessions and rejects work after close', async () => {
    let active = 0;
    let maximum = 0;
    const runtime = new RelayInspectorRuntime(() =>
      scriptedClient(() => data({ nodes: 0, subscriptions: 0, patterns: 0, retained: 0 }), [], {
        connected: 0,
        closed: 0,
      })
    );
    const slow = new RelayInspectorRuntime(() => ({
      connect: async () => {
        active += 1;
        maximum = Math.max(maximum, active);
        await Promise.resolve();
      },
      send: async () => data({ nodes: 0, subscriptions: 0, patterns: 0, retained: 0 }),
      close: () => {
        active -= 1;
      },
    }));
    await Promise.all([
      slow.counts(config, 'a'),
      slow.counts(config, 'b'),
      slow.counts(config, 'c'),
    ]);
    expect(maximum).toBe(1);
    await runtime.close();
    await expect(runtime.counts(config, 'a')).rejects.toThrow('Relay inspector runtime is closed');
  });

  test('keeps a preview on a code-point boundary', async () => {
    const emoji = '\u{1F600}';
    const body = `${'a'.repeat(RELAY_RETAINED_PREVIEW_CHARS - 1)}${emoji}tail`;
    const { runtime } = runtimeFor(() =>
      data({ retained: [{ topic: 't', mid: 'm', ts: 1, expiresAt: 2, data: body }] })
    );
    const [row] = (await runtime.retained(config, 'o', { start: 0, end: 0 })).items;
    expect(row.preview).toBe('a'.repeat(RELAY_RETAINED_PREVIEW_CHARS - 1));
    expect(row.truncated).toBe(true);
    expect(row.bytes).toBe(RELAY_RETAINED_PREVIEW_CHARS - 1 + 4 + 4);
  });
});
