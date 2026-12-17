import { describe, expect, test } from 'bun:test';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { bqRelayRepository } from '../src/features/relay/infrastructure/bqRelayRepository';
import './domSetup';

const INSTALL_PATH = `${import.meta.dir}/../src/lib/demo/install.ts`;

describe('demo Relay inspector backend', () => {
  test('serves every read-only Relay contract without escaping to the network', async () => {
    const previousHref = window.location.href;
    const previousWindowFetch = window.fetch;
    const previousGlobalFetch = globalThis.fetch;
    const connection = useConnectionStore.getState();
    const escaped: string[] = [];
    window.location.href = 'http://localhost:5273/relay?demo';
    window.fetch = (async (input: RequestInfo | URL) => {
      escaped.push(String(input));
      throw new Error('Demo request escaped to the network');
    }) as typeof window.fetch;
    const installModule = (await import(
      `${INSTALL_PATH}?relay=${encodeURIComponent(import.meta.file)}`
    )) as { installDemo: () => () => void };
    const uninstall = installModule.installDemo();
    globalThis.fetch = window.fetch;
    useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '' });

    try {
      const overview = await bqRelayRepository.overview(0, 24);
      expect(overview.total).toBe(3);
      expect(overview.namespaces.map((entry) => entry.namespace)).toEqual([
        'orders',
        'payments',
        'status',
      ]);
      expect(overview.namespaces[0].counts).toEqual({
        nodes: 3,
        subscriptions: 4,
        patterns: 3,
        retained: 2,
      });
      expect((await bqRelayRepository.overview(1, 1)).page).toEqual({
        start: 1,
        end: 1,
        hasMore: true,
      });

      const nodes = await bqRelayRepository.nodes('orders', 0, 24);
      expect(nodes.items.map((node) => node.info.name)).toEqual([
        'billing',
        'shipping',
        'legacy-sync',
      ]);
      const legacy = nodes.items[2];
      expect(legacy.dropped).toBeGreaterThan(0);
      expect(legacy.lastHeartbeat).toBeNull();
      expect(legacy.leaseUntil).toBeLessThan(Date.now());

      const byNode = await bqRelayRepository.subscriptions(
        'orders',
        { nodeId: nodes.items[0].id },
        0,
        24
      );
      expect(byNode.items.map((row) => row.pattern)).toEqual(['orders.*.created', 'orders.>']);
      const byPattern = await bqRelayRepository.subscriptions(
        'orders',
        { pattern: 'orders.*.created' },
        0,
        24
      );
      expect(byPattern.items).toHaveLength(2);
      expect((await bqRelayRepository.patterns('orders', 0, 24)).items).toEqual([
        { pattern: 'orders.*.created', subscriptions: 2 },
        { pattern: 'orders.>', subscriptions: 1 },
        { pattern: 'orders.eu.>', subscriptions: 1 },
      ]);

      const retained = await bqRelayRepository.retained('orders', 0, 24);
      expect(retained.previewChars).toBe(1024);
      expect(retained.items[0]).toMatchObject({ topic: 'orders.eu.created', truncated: true });
      expect(retained.items[0].preview).toHaveLength(1024);
      expect(retained.items[1].truncated).toBe(false);

      expect(await bqRelayRepository.connections('orders', nodes.items[0].id)).toEqual([
        { address: '10.0.4.21:51234', age: 3_540, idle: 2 },
      ]);
      expect((await bqRelayRepository.nodes('missing', 0, 24)).items).toEqual([]);

      const write = await window.fetch(
        'http://localhost:6800/relay/orders/retained?target=%2Fapi',
        {
          method: 'POST',
        }
      );
      expect(write.status).toBe(405);
      const invalid = await window.fetch(
        'http://localhost:6800/relay/orders/nodes?target=%2Fapi&start=0&end=100'
      );
      expect(invalid.status).toBe(400);
      const unknown = await window.fetch('http://localhost:6800/relay/orders/sweep?target=%2Fapi');
      expect(unknown.status).toBe(404);
      const both = await window.fetch(
        'http://localhost:6800/relay/orders/subscriptions?target=%2Fapi&nodeId=a&pattern=b'
      );
      expect(both.status).toBe(400);
      expect(escaped).toEqual([]);
    } finally {
      globalThis.fetch = previousGlobalFetch;
      uninstall();
      window.fetch = previousWindowFetch;
      window.location.href = previousHref;
      useConnectionStore.setState({
        baseUrl: connection.baseUrl,
        token: connection.token,
        agentToken: connection.agentToken,
      });
    }
  });
});
