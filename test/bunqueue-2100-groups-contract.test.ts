import { afterEach, describe, expect, test } from 'bun:test';
import { routeQueueOperationsRequest } from '../agent/queue/routes';
import type { QueueOperationsPort } from '../agent/queue/types';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { bqQueueOperationsRepository } from '../src/features/queue-operations/infrastructure/bqQueueOperationsRepository';
import { createDemoQueueOperations } from '../src/lib/demo/queueOperations';
import { config, fakeRuntime, post } from './queue-operations-agent.helpers';

const realFetch = globalThis.fetch;

function runtimeWithGroups(calls: string[]): QueueOperationsPort {
  return {
    ...fakeRuntime(calls),
    groups: async (_config, queue, status, start, end) => {
      calls.push(`groups:${queue}:${status}:${start}:${end}`);
      return {
        total: 3,
        counts: { waiting: 1, limited: 0, maxed: 1, paused: 1 },
        groups: status
          ? [{ id: 'tenant-b', status, count: 2 }]
          : [
              { id: 'tenant-a', status: 'waiting' },
              { id: 'tenant-b', status: 'maxed' },
            ],
      };
    },
    setGroupConcurrency: async (_config, queue, groupId, concurrency, ttlSeconds) => {
      calls.push(`group-concurrency:${queue}:${groupId}:${concurrency}:${ttlSeconds}`);
    },
  };
}

const listRoute = (query: string, runtime: QueueOperationsPort) =>
  routeQueueOperationsRequest(
    new Request(`http://agent/queue-operations/orders/group-list?target=%2Fapi${query}`),
    '/queue-operations/orders/group-list',
    'GET',
    config,
    runtime,
    true
  );

const concurrencyRoute = (body: unknown, runtime: QueueOperationsPort) =>
  routeQueueOperationsRequest(
    post('/queue-operations/orders/groups/concurrency?target=%2Fapi', body),
    '/queue-operations/orders/groups/concurrency',
    'POST',
    config,
    runtime,
    true
  );

describe('Bunqueue 2.10 group discovery agent contract', () => {
  test('lists groups with per-status counts, optionally filtered and paged', async () => {
    const calls: string[] = [];
    const runtime = runtimeWithGroups(calls);
    const all = await listRoute('', runtime);
    expect(all?.status).toBe(200);
    expect(all?.body).toEqual({
      ok: true,
      groups: {
        total: 3,
        counts: { waiting: 1, limited: 0, maxed: 1, paused: 1 },
        groups: [
          { id: 'tenant-a', status: 'waiting' },
          { id: 'tenant-b', status: 'maxed' },
        ],
      },
    });
    await listRoute('&status=maxed&start=25&end=49', runtime);
    expect(calls).toEqual(['groups:orders:undefined:0:49', 'groups:orders:maxed:25:49']);
  });

  test.each([
    ['&status=stalled', 'Group status must be waiting, limited, maxed or paused'],
    ['&start=0&end=100', 'Group list page must contain at most 100 groups'],
    ['&start=10&end=9', 'Group list end must be at least start'],
    ['&groupId=a', 'Unknown Queue operation option: groupId'],
  ])('rejects an invalid group list query %s before touching the broker', async (query, error) => {
    const calls: string[] = [];
    await expect(listRoute(query, runtimeWithGroups(calls))).rejects.toThrow(error);
    expect(calls).toEqual([]);
  });

  test('forwards an optional concurrency TTL in seconds and validates it', async () => {
    const calls: string[] = [];
    const runtime = runtimeWithGroups(calls);
    await concurrencyRoute({ groupId: 'g', concurrency: 2 }, runtime);
    await concurrencyRoute({ groupId: 'g', concurrency: 2, ttlSeconds: 1.5 }, runtime);
    expect(calls).toEqual([
      'group-concurrency:orders:g:2:undefined',
      'group-concurrency:orders:g:2:1.5',
    ]);
    for (const ttlSeconds of [0, -1, '30', 31_536_001, Number.MAX_SAFE_INTEGER]) {
      await expect(
        concurrencyRoute({ groupId: 'g', concurrency: 2, ttlSeconds }, runtime)
      ).rejects.toThrow('ttlSeconds must be a positive number');
    }
    expect(calls).toHaveLength(2);
  });
});

describe('Bunqueue 2.10 group discovery client adapter', () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
    useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '' });
  });

  const respondWith = (payload: unknown, seen: string[] = []) => {
    useConnectionStore.setState({ baseUrl: 'http://server.test', token: '', agentToken: '' });
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      seen.push(`${request.method} ${new URL(request.url).pathname}${new URL(request.url).search}`);
      if (request.method === 'POST') seen.push(JSON.stringify(await request.json()));
      return Response.json(payload);
    }) as typeof fetch;
  };

  test('parses a valid group list and pins the request to the target', async () => {
    const seen: string[] = [];
    const groups = {
      total: 2,
      counts: { waiting: 1, limited: 0, maxed: 0, paused: 1 },
      groups: [{ id: 'tenant-b', status: 'paused', count: 4 }],
    };
    respondWith({ ok: true, groups }, seen);
    expect(await bqQueueOperationsRepository.groups('orders', 'paused', 0, 24)).toEqual(groups);
    expect(seen[0]).toBe(
      'GET /queue-operations/orders/group-list?target=http%3A%2F%2Fserver.test&status=paused&start=0&end=24'
    );
  });

  test.each([
    { total: -1, counts: { waiting: 0, limited: 0, maxed: 0, paused: 0 }, groups: [] },
    { total: 1, counts: { waiting: 0, limited: 0, maxed: 0 }, groups: [] },
    {
      total: 1,
      counts: { waiting: 1, limited: 0, maxed: 0, paused: 0 },
      groups: [{ id: 'a', status: 'stalled' }],
    },
    {
      total: 1,
      counts: { waiting: 1, limited: 0, maxed: 0, paused: 0 },
      groups: Array.from({ length: 101 }, (_, index) => ({ id: `g${index}`, status: 'waiting' })),
    },
  ])('rejects a malformed group list instead of rendering guessed state', async (groups) => {
    respondWith({ ok: true, groups });
    await expect(bqQueueOperationsRepository.groups('orders', undefined, 0, 24)).rejects.toThrow(
      'Malformed Queue group list response'
    );
  });

  test('sends ttlSeconds only when a TTL is chosen', async () => {
    const seen: string[] = [];
    respondWith({ ok: true, applied: true }, seen);
    await bqQueueOperationsRepository.setGroupConcurrency('orders', 'g', 3);
    await bqQueueOperationsRepository.setGroupConcurrency('orders', 'g', 3, 45);
    expect(seen[1]).toBe('{"groupId":"g","concurrency":3}');
    expect(seen[3]).toBe('{"groupId":"g","concurrency":3,"ttlSeconds":45}');
  });
});

describe('Bunqueue 2.10 group discovery demo', () => {
  const demo = (path: string, init?: RequestInit) =>
    createDemoQueueOperations()(
      new Request(`http://localhost:6800/queue-operations/image-processing/${path}`, init),
      `/queue-operations/image-processing/${path.split('?')[0]}`
    );

  test('seeds one group per broker status with precedence-correct counts', async () => {
    const body = (await (await demo('group-list?target=%2Fapi')).json()) as {
      groups: { total: number; counts: Record<string, number>; groups: { status: string }[] };
    };
    expect(body.groups.total).toBe(4);
    expect(body.groups.counts).toEqual({ waiting: 1, limited: 1, maxed: 1, paused: 1 });
    const paused = (await (await demo('group-list?target=%2Fapi&status=paused')).json()) as {
      groups: { groups: unknown[] };
    };
    expect(paused.groups.groups).toEqual([{ id: 'tenant-umbrella', status: 'paused', count: 5 }]);
    const group = (await (await demo('groups?target=%2Fapi&groupId=tenant-initech')).json()) as {
      group: { status: string; meta: unknown };
    };
    expect(group.group.status).toBe('limited');
    expect(group.group.meta).toEqual({ limit: { max: 5, duration: 60_000 } });
  });

  test('validates the concurrency TTL like the agent', async () => {
    const send = (ttlSeconds: unknown) =>
      demo('groups/concurrency?target=%2Fapi', {
        method: 'POST',
        body: JSON.stringify({ groupId: 'tenant-acme', concurrency: 3, ttlSeconds }),
      });
    expect((await send(30)).status).toBe(200);
    expect((await send(0)).status).toBe(400);
    expect((await demo('group-list?target=%2Fapi&status=nope')).status).toBe(400);
  });
});
