/**
 * Demo control-agent Relay inspector: the same read-only routes, query rules
 * and response shapes as `agent/relay/routes.ts`, served from fixed sample data.
 */
import { jsonResponse } from './responses';
import type { Json } from './shared';

const PREVIEW_CHARS = 1024;
const MAX_PAGE = 100;
const VIEWS = new Set(['counts', 'nodes', 'subscriptions', 'patterns', 'retained', 'connections']);

interface DemoNode {
  id: string;
  name: string;
  host: string;
  pid: number;
  ageMs: number;
  leaseMs: number;
  heartbeatMs: number | null;
  backlog: number;
  dropped: number;
  subscriptions: Array<[endpointId: string, pattern: string]>;
  streams: Array<[address: string, age: number, idle: number]>;
}

interface DemoRetained {
  topic: string;
  ageMs: number;
  ttlMs: number;
  data: string;
}

const ORDER_LINES = Array.from({ length: 40 }, (_, index) => ({
  sku: `SKU-${String(index + 1).padStart(4, '0')}`,
  quantity: (index % 3) + 1,
  unitPrice: 12.5 + index,
}));

const NAMESPACES: Readonly<Record<string, { nodes: DemoNode[]; retained: DemoRetained[] }>> = {
  payments: {
    nodes: [
      node('3f6c2b8e-6a51-4d0e-9a52-2d6b1c0f9a11', 'ledger', 'pay-1', 2_211, 7_200_000, {
        subscriptions: [['ep-1', 'payments.>']],
      }),
    ],
    retained: [],
  },
  status: {
    nodes: [],
    retained: [
      {
        topic: 'status.system.banner',
        ageMs: 600_000,
        ttlMs: 86_400_000,
        data: JSON.stringify({ level: 'info', text: 'Maintenance window starts at 02:00 UTC' }),
      },
    ],
  },
  orders: {
    nodes: [
      node('9b1d4f2a-7c3e-4b8a-a1f0-5e2d7c9b3a01', 'billing', 'api-1', 4_812, 3_600_000, {
        backlog: 2,
        subscriptions: [
          ['ep-1', 'orders.*.created'],
          ['ep-2', 'orders.>'],
        ],
        streams: [['10.0.4.21:51234', 3_540, 2]],
      }),
      node('c27e8d10-2f4b-4e6a-9d3c-8b7a6f5e4d02', 'shipping', 'api-2', 4_907, 1_800_000, {
        backlog: 41,
        subscriptions: [['ep-1', 'orders.eu.>']],
        streams: [['10.0.4.22:50112', 1_790, 0]],
      }),
      node('e8f7a6b5-c4d3-4e2f-8a1b-0c9d8e7f6a03', 'legacy-sync', 'batch-1', 1_120, 86_400_000, {
        leaseMs: -95_000,
        heartbeatMs: null,
        backlog: 10_000,
        dropped: 14,
        subscriptions: [['ep-1', 'orders.*.created']],
      }),
    ],
    retained: [
      {
        topic: 'orders.eu.created',
        ageMs: 45_000,
        ttlMs: 3_600_000,
        data: JSON.stringify({ orderId: 'ord_8f3a', region: 'eu', lines: ORDER_LINES }),
      },
      {
        topic: 'orders.us.created',
        ageMs: 120_000,
        ttlMs: 900_000,
        data: JSON.stringify({ orderId: 'ord_77c1', region: 'us', total: 42.5 }),
      },
    ],
  },
};

function node(
  id: string,
  name: string,
  host: string,
  pid: number,
  ageMs: number,
  extra: Partial<DemoNode>
): DemoNode {
  return {
    id,
    name,
    host,
    pid,
    ageMs,
    leaseMs: 22_000,
    heartbeatMs: 8_000,
    backlog: 0,
    dropped: 0,
    subscriptions: [],
    streams: [],
    ...extra,
  };
}

export function demoRelayResponse(url: URL, path: string): Response {
  try {
    return jsonResponse(route(url.searchParams, path));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return jsonResponse({ ok: false, error: message }, message.startsWith('Unknown') ? 404 : 400);
  }
}

function route(query: URLSearchParams, path: string): Json {
  const segments = path.replace(/\/+$/, '').split('/').filter(Boolean);
  const now = Date.now();
  if (segments.length === 1) {
    exact(query, ['target', 'start', 'end']);
    const [start, end] = range(query);
    const names = Object.keys(NAMESPACES).sort();
    return {
      ok: true,
      namespaces: names
        .slice(start, end + 1)
        .map((namespace) => ({ namespace, counts: counts(namespace) })),
      total: names.length,
      page: { start, end, hasMore: names.length > end + 1 },
    };
  }
  const view = segments[2];
  if (segments.length !== 3 || !VIEWS.has(view)) throw new Error('Unknown Relay inspector route');
  const namespace = decodeURIComponent(segments[1]);
  const data = NAMESPACES[namespace] ?? { nodes: [], retained: [] };
  if (view === 'counts') {
    exact(query, ['target']);
    return { ok: true, namespace, counts: counts(namespace) };
  }
  if (view === 'connections') {
    exact(query, ['target', 'nodeId']);
    const nodeId = query.get('nodeId') ?? '';
    if (!nodeId.trim()) throw new Error('nodeId must be a non-empty string');
    const found = data.nodes.find((entry) => entry.id === nodeId);
    const connections = (found?.streams ?? []).map(([address, age, idle]) => ({
      address,
      age,
      idle,
    }));
    return { ok: true, namespace, nodeId, connections };
  }
  const extra = view === 'subscriptions' ? ['nodeId', 'pattern'] : [];
  exact(query, ['target', 'start', 'end', ...extra]);
  const [start, end] = range(query);
  const page = <T>(rows: T[]) => ({
    rows: rows.slice(start, end + 1),
    page: { start, end, hasMore: rows.length > end + 1 },
  });
  if (view === 'nodes') {
    const { rows, page: info } = page(data.nodes.map((entry) => nodeState(entry, now)));
    return { ok: true, namespace, nodes: rows, page: info };
  }
  const subscriptions = data.nodes.flatMap((entry) =>
    entry.subscriptions.map(([endpointId, pattern]) => ({ nodeId: entry.id, endpointId, pattern }))
  );
  if (view === 'subscriptions') {
    const nodeId = query.get('nodeId');
    const pattern = query.get('pattern');
    if (nodeId !== null && pattern !== null) {
      throw new Error('Filter Relay subscriptions by nodeId or pattern, not both');
    }
    const matching = subscriptions.filter(
      (row) =>
        (nodeId === null || row.nodeId === nodeId) && (pattern === null || row.pattern === pattern)
    );
    const { rows, page: info } = page(matching);
    const filter = nodeId !== null ? { nodeId } : pattern !== null ? { pattern } : null;
    return { ok: true, namespace, filter, subscriptions: rows, page: info };
  }
  if (view === 'patterns') {
    const tally = new Map<string, number>();
    for (const row of subscriptions) tally.set(row.pattern, (tally.get(row.pattern) ?? 0) + 1);
    const patterns = [...tally.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([pattern, count]) => ({ pattern, subscriptions: count }));
    const { rows, page: info } = page(patterns);
    return { ok: true, namespace, patterns: rows, page: info };
  }
  const { rows, page: info } = page(data.retained.map((entry) => retainedState(entry, now)));
  return { ok: true, namespace, retained: rows, previewChars: PREVIEW_CHARS, page: info };
}

function counts(namespace: string): Json {
  const data = NAMESPACES[namespace];
  const patterns = new Set(data?.nodes.flatMap((entry) => entry.subscriptions.map(([, p]) => p)));
  return {
    nodes: data?.nodes.length ?? 0,
    subscriptions: data?.nodes.reduce((sum, entry) => sum + entry.subscriptions.length, 0) ?? 0,
    patterns: patterns.size,
    retained: data?.retained.length ?? 0,
  };
}

function nodeState(entry: DemoNode, now: number): Json {
  return {
    id: entry.id,
    info: { name: entry.name, host: entry.host, pid: entry.pid, version: null },
    registeredAt: now - entry.ageMs,
    leaseUntil: now + entry.leaseMs,
    lastHeartbeat: entry.heartbeatMs === null ? null : now - entry.heartbeatMs,
    backlog: entry.backlog,
    dropped: entry.dropped,
    subscriptions: entry.subscriptions.length,
  };
}

function retainedState(entry: DemoRetained, now: number): Json {
  const ts = now - entry.ageMs;
  const preview = entry.data.slice(0, PREVIEW_CHARS);
  return {
    topic: entry.topic,
    mid: `${String(ts).padStart(15, '0')}-000000`,
    ts,
    expiresAt: ts + entry.ttlMs,
    preview,
    bytes: new TextEncoder().encode(entry.data).byteLength,
    truncated: preview.length < entry.data.length,
  };
}

function exact(query: URLSearchParams, allowed: readonly string[]): void {
  for (const key of query.keys()) {
    if (!allowed.includes(key)) throw new Error(`Invalid Relay inspector option: ${key}`);
    if (query.getAll(key).length !== 1) throw new Error(`Duplicate Relay inspector option: ${key}`);
  }
  if (!query.get('target')) throw new Error('Managed Bunqueue target is required');
}

function range(query: URLSearchParams): [number, number] {
  const index = (raw: string | null, fallback: number) => {
    if (raw === null) return fallback;
    if (!/^\d+$/.test(raw) || Number(raw) > 1_000_000) {
      throw new Error('Relay page bounds must be integers from 0 to 1000000');
    }
    return Number(raw);
  };
  const start = index(query.get('start'), 0);
  const end = index(query.get('end'), start + 24);
  if (end < start || end - start >= MAX_PAGE) {
    throw new Error(`Relay page must be an inclusive range of at most ${MAX_PAGE} rows`);
  }
  return [start, end];
}
