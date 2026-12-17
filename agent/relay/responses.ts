/**
 * Strict readers for Bunqueue's Relay TCP replies (`{ ok: true, data, reqId }`).
 * Anything outside the documented shape is refused instead of forwarded.
 */
import { isRelayId, isRelayPattern, isRelayTopic, utf8ByteLength } from './grammar';
import {
  RELAY_RETAINED_PREVIEW_CHARS,
  RelayBrokerError,
  type RelayCounts,
  type RelayNodeConnection,
  type RelayNodeInfoView,
  type RelayNodeView,
  type RelayPatternState,
  type RelayRetainedView,
  type RelaySubscriptionState,
} from './types';

const MAX_BROKER_ERROR_CHARS = 500;
const MAX_INFO_CHARS = 1024;
const MAX_ADDRESS_CHARS = 512;

export function relayData(reply: unknown, command: string): Record<string, unknown> {
  if (!isRecord(reply)) throw malformed(command);
  if (reply.ok !== true) {
    const detail =
      typeof reply.error === 'string' && reply.error
        ? reply.error.slice(0, MAX_BROKER_ERROR_CHARS)
        : 'no error message';
    throw new RelayBrokerError(`Bunqueue refused ${command}: ${detail}`);
  }
  if (!isRecord(reply.data)) throw malformed(command);
  return reply.data;
}

export function parseNamespaces(reply: unknown): string[] {
  const list = relayData(reply, 'RelayGetNamespaces').namespaces;
  if (!Array.isArray(list) || !list.every(isRelayId) || new Set(list).size !== list.length) {
    throw malformed('RelayGetNamespaces');
  }
  return list;
}

export function parseCounts(reply: unknown): RelayCounts {
  const data = relayData(reply, 'RelayGetCounts');
  const { nodes, subscriptions, patterns, retained } = data;
  if (
    !count(nodes) ||
    !count(subscriptions) ||
    !count(patterns) ||
    !count(retained) ||
    patterns > subscriptions
  ) {
    throw malformed('RelayGetCounts');
  }
  return { nodes, subscriptions, patterns, retained };
}

export function parseNodes(reply: unknown, maxRows: number): RelayNodeView[] {
  return rows(reply, 'RelayGetNodes', 'nodes', maxRows, (node) => {
    if (
      !isRecord(node) ||
      !isRelayId(node.id) ||
      !count(node.registeredAt) ||
      !count(node.leaseUntil) ||
      !optionalCount(node.lastHeartbeat) ||
      !count(node.backlog) ||
      !count(node.dropped) ||
      !count(node.subscriptions)
    ) {
      return null;
    }
    const info = nodeInfo(node.info);
    if (!info) return null;
    return {
      id: node.id,
      info,
      registeredAt: node.registeredAt,
      leaseUntil: node.leaseUntil,
      lastHeartbeat: node.lastHeartbeat ?? null,
      backlog: node.backlog,
      dropped: node.dropped,
      subscriptions: node.subscriptions,
    };
  });
}

export function parseSubscriptions(reply: unknown, maxRows: number): RelaySubscriptionState[] {
  return rows(reply, 'RelayGetSubscriptions', 'subscriptions', maxRows, (row) =>
    isRecord(row) && isRelayId(row.nodeId) && isRelayId(row.endpointId) && isRelayPattern(row.pattern)
      ? { nodeId: row.nodeId, endpointId: row.endpointId, pattern: row.pattern }
      : null
  );
}

export function parsePatterns(reply: unknown, maxRows: number): RelayPatternState[] {
  return rows(reply, 'RelayGetPatterns', 'patterns', maxRows, (row) =>
    isRecord(row) && isRelayPattern(row.pattern) && count(row.subscriptions) && row.subscriptions > 0
      ? { pattern: row.pattern, subscriptions: row.subscriptions }
      : null
  );
}

export function parseRetained(reply: unknown, maxRows: number): RelayRetainedView[] {
  return rows(reply, 'RelayGetRetained', 'retained', maxRows, (row) => {
    if (
      !isRecord(row) ||
      !isRelayTopic(row.topic) ||
      typeof row.mid !== 'string' ||
      !row.mid ||
      row.mid.length > MAX_INFO_CHARS ||
      !count(row.ts) ||
      !count(row.expiresAt) ||
      typeof row.data !== 'string'
    ) {
      return null;
    }
    const preview = previewOf(row.data);
    return {
      topic: row.topic,
      mid: row.mid,
      ts: row.ts,
      expiresAt: row.expiresAt,
      preview,
      bytes: utf8ByteLength(row.data),
      truncated: preview.length < row.data.length,
    };
  });
}

export function parseConnections(reply: unknown): RelayNodeConnection[] {
  return rows(reply, 'RelayGetNodeConnections', 'connections', Number.MAX_SAFE_INTEGER, (row) =>
    isRecord(row) &&
    typeof row.address === 'string' &&
    row.address.length > 0 &&
    row.address.length <= MAX_ADDRESS_CHARS &&
    count(row.age) &&
    count(row.idle)
      ? { address: row.address, age: row.age, idle: row.idle }
      : null
  );
}

/** Cut on a code-point boundary so the preview never ends in half a surrogate pair. */
export function previewOf(data: string): string {
  if (data.length <= RELAY_RETAINED_PREVIEW_CHARS) return data;
  let end = RELAY_RETAINED_PREVIEW_CHARS;
  const last = data.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return data.slice(0, end);
}

function rows<T>(
  reply: unknown,
  command: string,
  key: string,
  maxRows: number,
  parse: (row: unknown) => T | null
): T[] {
  const list = relayData(reply, command)[key];
  if (!Array.isArray(list) || list.length > maxRows) throw malformed(command);
  return list.map((row) => {
    const parsed = parse(row);
    if (parsed === null) throw malformed(command);
    return parsed;
  });
}

function nodeInfo(value: unknown): RelayNodeInfoView | null {
  if (!isRecord(value)) return null;
  const text = (field: unknown) =>
    field === undefined || field === null
      ? null
      : typeof field === 'string' && field.length <= MAX_INFO_CHARS
        ? field
        : undefined;
  const name = text(value.name);
  const host = text(value.host);
  const version = text(value.version);
  const pid = value.pid ?? null;
  if (name === undefined || host === undefined || version === undefined) return null;
  if (pid !== null && !Number.isSafeInteger(pid)) return null;
  return { name, host, pid: pid as number | null, version };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function count(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function optionalCount(value: unknown): value is number | null | undefined {
  return value === undefined || value === null || count(value);
}

function malformed(command: string): RelayBrokerError {
  return new RelayBrokerError(`Bunqueue returned a malformed ${command} response`);
}
