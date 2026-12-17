import { getBaseUrl } from '@/components/dashboard/stores/connectionStore';
import { decodedHttpPathSegment } from '../upstreamPaths';
import { agentRequest } from './transport';

export type RelaySubscriptionFilterQuery = { nodeId: string } | { pattern: string };

const withSignal = (signal?: AbortSignal): RequestInit | undefined =>
  signal ? { signal } : undefined;

/** Namespaces `.` and `..` are refused here: URL parsing would rewrite the route. */
const namespacePath = (namespace: string, view: string) =>
  `/relay/${decodedHttpPathSegment(namespace, 'Relay namespace', 256)}/${view}`;

function pinned(extra: Record<string, string | number> = {}): string {
  const query = new URLSearchParams({ target: getBaseUrl() });
  for (const [key, value] of Object.entries(extra)) query.set(key, String(value));
  return query.toString();
}

/** Raw, read-only control-agent transport; the feature adapter validates every response. */
export const relayApi = {
  overview: (start: number, end: number, signal?: AbortSignal): Promise<unknown> =>
    agentRequest(`/relay?${pinned({ start, end })}`, withSignal(signal)),
  nodes: (namespace: string, start: number, end: number, signal?: AbortSignal): Promise<unknown> =>
    agentRequest(
      `${namespacePath(namespace, 'nodes')}?${pinned({ start, end })}`,
      withSignal(signal)
    ),
  subscriptions: (
    namespace: string,
    filter: RelaySubscriptionFilterQuery | undefined,
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<unknown> =>
    agentRequest(
      `${namespacePath(namespace, 'subscriptions')}?${pinned({ ...filter, start, end })}`,
      withSignal(signal)
    ),
  patterns: (
    namespace: string,
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<unknown> =>
    agentRequest(
      `${namespacePath(namespace, 'patterns')}?${pinned({ start, end })}`,
      withSignal(signal)
    ),
  retained: (
    namespace: string,
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<unknown> =>
    agentRequest(
      `${namespacePath(namespace, 'retained')}?${pinned({ start, end })}`,
      withSignal(signal)
    ),
  connections: (namespace: string, nodeId: string, signal?: AbortSignal): Promise<unknown> =>
    agentRequest(
      `${namespacePath(namespace, 'connections')}?${pinned({ nodeId })}`,
      withSignal(signal)
    ),
};
