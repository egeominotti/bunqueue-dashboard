import { relayIdError, relayPatternError } from './grammar';
import {
  RELAY_MAX_PAGE_SIZE,
  type RelayRange,
  type RelaySubscriptionFilter,
} from './types';

const MAX_RELAY_INDEX = 1_000_000;
const DEFAULT_PAGE_SIZE = 25;

export function exactRelayQuery(url: string, allowed: readonly string[]): URLSearchParams {
  const query = new URL(url).searchParams;
  for (const key of query.keys()) {
    if (!allowed.includes(key)) throw new Error(`Unknown Relay inspector option: ${key}`);
    if (query.getAll(key).length !== 1) throw new Error(`Duplicate Relay inspector option: ${key}`);
  }
  return query;
}

export function validateRelayNamespace(value: string): string {
  const error = relayIdError(value, 'Relay namespace');
  if (error) throw new Error(error);
  return value;
}

export function requiredRelayNodeId(value: string | null): string {
  const error = relayIdError(value ?? '', 'nodeId');
  if (error) throw new Error(error);
  return value as string;
}

/** Redis-style inclusive `[start, end]`, defaulting to the first 25 rows, capped at 100. */
export function relayRange(query: URLSearchParams): RelayRange {
  const start = optionalIndex(query.get('start'), 'start', 0);
  const end = optionalIndex(
    query.get('end'),
    'end',
    Math.min(start + DEFAULT_PAGE_SIZE - 1, MAX_RELAY_INDEX)
  );
  if (end < start) throw new Error('Relay page end must be at least start');
  if (end - start >= RELAY_MAX_PAGE_SIZE) {
    throw new Error(`Relay page must contain at most ${RELAY_MAX_PAGE_SIZE} rows`);
  }
  return { start, end };
}

/** At most one of `nodeId` or `pattern`, exactly as `RelayGetSubscriptions` accepts. */
export function subscriptionFilter(query: URLSearchParams): RelaySubscriptionFilter | undefined {
  const nodeId = query.get('nodeId');
  const pattern = query.get('pattern');
  if (nodeId !== null && pattern !== null) {
    throw new Error('Filter Relay subscriptions by nodeId or pattern, not both');
  }
  if (nodeId !== null) return { nodeId: requiredRelayNodeId(nodeId) };
  if (pattern !== null) {
    const error = relayPatternError(pattern);
    if (error) throw new Error(`Relay ${error}`);
    return { pattern };
  }
  return undefined;
}

function optionalIndex(raw: string | null, label: string, fallback: number): number {
  if (raw === null) return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`${label} must be a non-negative integer`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value > MAX_RELAY_INDEX) {
    throw new Error(`${label} must be an integer from 0 to ${MAX_RELAY_INDEX}`);
  }
  return value;
}
