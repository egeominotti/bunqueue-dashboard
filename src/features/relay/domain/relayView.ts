import type { RelayNode, RelaySubscriptionFilter } from '../application/RelayRepository';

/** Rows per Relay table page; the agent caps any page at 100. */
export const RELAY_PAGE_SIZE = 25;

export const RELAY_VIEWS = ['nodes', 'subscriptions', 'patterns', 'retained'] as const;
export type RelayView = (typeof RELAY_VIEWS)[number];

export type SubscriptionFilterKind = 'all' | 'node' | 'pattern';

export function pageRange(page: number, size = RELAY_PAGE_SIZE): { start: number; end: number } {
  const start = Math.max(0, page) * size;
  return { start, end: start + size - 1 };
}

export type LeaseState = 'healthy' | 'expired';

/** Bunqueue keeps an expired node listed until the next sweep removes it. */
export function leaseState(node: Pick<RelayNode, 'leaseUntil'>, now: number): LeaseState {
  return node.leaseUntil > now ? 'healthy' : 'expired';
}

/** Compact seconds as `45s`, `3m 2s` or `2h 5m`. */
export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 60) return `${Math.floor(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${Math.floor(seconds % 60)}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** Signed distance to a lease deadline: `in 12s` or `5s ago`. */
export function formatUntil(target: number, now: number): string {
  const delta = Math.round((target - now) / 1000);
  return delta >= 0 ? `in ${formatSeconds(delta)}` : `${formatSeconds(-delta)} ago`;
}

/** Process facts the Relay client reported when it registered, in a stable order. */
export function nodeProcessFacts(node: Pick<RelayNode, 'info'>): string[] {
  const { host, pid, version } = node.info;
  return [
    host ? `host ${host}` : null,
    pid !== null ? `pid ${pid}` : null,
    version ? `v${version.replace(/^v/i, '')}` : null,
  ].filter((fact): fact is string => fact !== null);
}

/** Build the agent filter from the form draft; a blank value means no filter. */
export function subscriptionFilterOf(
  kind: SubscriptionFilterKind,
  value: string
): RelaySubscriptionFilter | undefined {
  const trimmed = value.trim();
  if (kind === 'all' || !trimmed) return undefined;
  return kind === 'node' ? { nodeId: trimmed } : { pattern: trimmed };
}

export type RelayFailureKind = 'agent-unreachable' | 'server-stopped' | 'other';

/** Classify a Relay request failure so the page can say what to do next. */
export function relayFailureKind(error: Error): RelayFailureKind {
  const status = (error as { status?: unknown }).status;
  if (
    status === 0 ||
    error.name === 'TypeError' ||
    /Failed to fetch|NetworkError|Load failed|ECONNREFUSED/i.test(error.message)
  ) {
    return 'agent-unreachable';
  }
  if (status === 409 && error.message.startsWith('Start the managed Bunqueue server')) {
    return 'server-stopped';
  }
  return 'other';
}
