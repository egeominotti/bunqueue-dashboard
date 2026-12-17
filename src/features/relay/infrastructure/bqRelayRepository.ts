import { bq } from '@/lib/bq';
import type {
  RelayConnection,
  RelayCounts,
  RelayList,
  RelayNode,
  RelayNodeInfo,
  RelayOverview,
  RelayPage,
  RelayPattern,
  RelayRepository,
  RelayRetained,
  RelaySubscription,
} from '../application/RelayRepository';

const MAX_PAGE_ROWS = 100;
const MAX_PREVIEW_CHARS = 1024;

export const bqRelayRepository: RelayRepository = {
  overview: async (start, end, signal) =>
    parseOverview(await bq.relay.overview(start, end, signal)),
  nodes: async (namespace, start, end, signal) =>
    parseList(await bq.relay.nodes(namespace, start, end, signal), namespace, 'nodes', node),
  subscriptions: async (namespace, filter, start, end, signal) =>
    parseList(
      await bq.relay.subscriptions(namespace, filter, start, end, signal),
      namespace,
      'subscriptions',
      subscription
    ),
  patterns: async (namespace, start, end, signal) =>
    parseList(
      await bq.relay.patterns(namespace, start, end, signal),
      namespace,
      'patterns',
      pattern
    ),
  retained: async (namespace, start, end, signal) => {
    const value = await bq.relay.retained(namespace, start, end, signal);
    const list = parseList(value, namespace, 'retained', retained);
    const previewChars = (value as Record<string, unknown>).previewChars;
    if (!count(previewChars) || previewChars < 1 || previewChars > MAX_PREVIEW_CHARS) {
      throw malformed('Relay retained');
    }
    return { ...list, previewChars };
  },
  connections: async (namespace, nodeId, signal) => {
    const root = okRecord(
      await bq.relay.connections(namespace, nodeId, signal),
      'Relay connections'
    );
    const list = root.connections;
    if (root.namespace !== namespace || root.nodeId !== nodeId || !Array.isArray(list)) {
      throw malformed('Relay connections');
    }
    return list.map((row) => checked(connection(row), 'Relay connections'));
  },
};

export function parseOverview(value: unknown): RelayOverview {
  const root = okRecord(value, 'Relay namespaces');
  const page = parsePage(root.page, 'Relay namespaces');
  const list = root.namespaces;
  if (!Array.isArray(list) || list.length > MAX_PAGE_ROWS || !count(root.total)) {
    throw malformed('Relay namespaces');
  }
  const namespaces = list.map((row) => {
    if (!isRecord(row) || !isId(row.namespace)) throw malformed('Relay namespaces');
    return { namespace: row.namespace, counts: checked(counts(row.counts), 'Relay namespaces') };
  });
  if (new Set(namespaces.map((row) => row.namespace)).size !== namespaces.length) {
    throw malformed('Relay namespaces');
  }
  return { namespaces, total: root.total, page };
}

function parseList<T>(
  value: unknown,
  namespace: string,
  key: string,
  parse: (row: unknown) => T | null
): RelayList<T> {
  const label = `Relay ${key}`;
  const root = okRecord(value, label);
  const list = root[key];
  if (root.namespace !== namespace || !Array.isArray(list) || list.length > MAX_PAGE_ROWS) {
    throw malformed(label);
  }
  const page = parsePage(root.page, label);
  if (list.length > page.end - page.start + 1) throw malformed(label);
  return { items: list.map((row) => checked(parse(row), label)), page };
}

function parsePage(value: unknown, label: string): RelayPage {
  if (
    !isRecord(value) ||
    !count(value.start) ||
    !count(value.end) ||
    value.end < value.start ||
    value.end - value.start >= MAX_PAGE_ROWS ||
    typeof value.hasMore !== 'boolean'
  ) {
    throw malformed(label);
  }
  return { start: value.start, end: value.end, hasMore: value.hasMore };
}

function counts(value: unknown): RelayCounts | null {
  if (!isRecord(value)) return null;
  const { nodes, subscriptions, patterns, retained } = value;
  return count(nodes) && count(subscriptions) && count(patterns) && count(retained)
    ? { nodes, subscriptions, patterns, retained }
    : null;
}

function node(value: unknown): RelayNode | null {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !count(value.registeredAt) ||
    !count(value.leaseUntil) ||
    !(value.lastHeartbeat === null || count(value.lastHeartbeat)) ||
    !count(value.backlog) ||
    !count(value.dropped) ||
    !count(value.subscriptions)
  ) {
    return null;
  }
  const info = nodeInfo(value.info);
  return info
    ? {
        id: value.id,
        info,
        registeredAt: value.registeredAt,
        leaseUntil: value.leaseUntil,
        lastHeartbeat: value.lastHeartbeat,
        backlog: value.backlog,
        dropped: value.dropped,
        subscriptions: value.subscriptions,
      }
    : null;
}

function nodeInfo(value: unknown): RelayNodeInfo | null {
  if (!isRecord(value)) return null;
  const { name, host, pid, version } = value;
  const text = (field: unknown) => field === null || typeof field === 'string';
  if (!text(name) || !text(host) || !text(version)) return null;
  if (pid !== null && !Number.isSafeInteger(pid)) return null;
  return {
    name: name as string | null,
    host: host as string | null,
    pid: pid as number | null,
    version: version as string | null,
  };
}

function subscription(value: unknown): RelaySubscription | null {
  return isRecord(value) && isId(value.nodeId) && isId(value.endpointId) && isText(value.pattern)
    ? { nodeId: value.nodeId, endpointId: value.endpointId, pattern: value.pattern }
    : null;
}

function pattern(value: unknown): RelayPattern | null {
  return isRecord(value) && isText(value.pattern) && count(value.subscriptions)
    ? { pattern: value.pattern, subscriptions: value.subscriptions }
    : null;
}

function retained(value: unknown): RelayRetained | null {
  if (
    !isRecord(value) ||
    !isText(value.topic) ||
    !isText(value.mid) ||
    !count(value.ts) ||
    !count(value.expiresAt) ||
    typeof value.preview !== 'string' ||
    value.preview.length > MAX_PREVIEW_CHARS ||
    !count(value.bytes) ||
    typeof value.truncated !== 'boolean'
  ) {
    return null;
  }
  const { topic, mid, ts, expiresAt, preview, bytes, truncated } = value;
  return { topic, mid, ts, expiresAt, preview, bytes, truncated };
}

function connection(value: unknown): RelayConnection | null {
  return isRecord(value) && isText(value.address) && count(value.age) && count(value.idle)
    ? { address: value.address, age: value.age, idle: value.idle }
    : null;
}

function checked<T>(value: T | null, label: string): T {
  if (value === null) throw malformed(label);
  return value;
}

function okRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value) || value.ok !== true) throw malformed(label);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const isId = (value: unknown): value is string => isText(value) && value.length <= 256;
const count = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
const malformed = (label: string) => new Error(`Malformed ${label} response`);
