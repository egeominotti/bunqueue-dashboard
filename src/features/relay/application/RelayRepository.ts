export interface RelayCounts {
  nodes: number;
  subscriptions: number;
  patterns: number;
  retained: number;
}

/** Redis-style inclusive range the agent served, and whether a further row exists. */
export interface RelayPage {
  start: number;
  end: number;
  hasMore: boolean;
}

export interface RelayNamespaceSummary {
  namespace: string;
  counts: RelayCounts;
}

export interface RelayOverview {
  namespaces: RelayNamespaceSummary[];
  total: number;
  page: RelayPage;
}

export interface RelayNodeInfo {
  name: string | null;
  host: string | null;
  pid: number | null;
  version: string | null;
}

export interface RelayNode {
  id: string;
  info: RelayNodeInfo;
  registeredAt: number;
  leaseUntil: number;
  lastHeartbeat: number | null;
  backlog: number;
  dropped: number;
  subscriptions: number;
}

export interface RelaySubscription {
  nodeId: string;
  endpointId: string;
  pattern: string;
}

export interface RelayPattern {
  pattern: string;
  subscriptions: number;
}

export interface RelayRetained {
  topic: string;
  mid: string;
  ts: number;
  expiresAt: number;
  preview: string;
  bytes: number;
  truncated: boolean;
}

export interface RelayConnection {
  address: string;
  /** Seconds since the subscriber stream opened. */
  age: number;
  /** Seconds since the stream last carried a message. */
  idle: number;
}

export interface RelayList<T> {
  items: T[];
  page: RelayPage;
}

export interface RelayRetainedList extends RelayList<RelayRetained> {
  /** Character cap the agent applied to every preview. */
  previewChars: number;
}

export type RelaySubscriptionFilter = { nodeId: string } | { pattern: string };

/** Read-only port: the dashboard exposes no Relay publish, delete or sweep. */
export interface RelayRepository {
  overview(start: number, end: number, signal?: AbortSignal): Promise<RelayOverview>;
  nodes(
    namespace: string,
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<RelayList<RelayNode>>;
  subscriptions(
    namespace: string,
    filter: RelaySubscriptionFilter | undefined,
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<RelayList<RelaySubscription>>;
  patterns(
    namespace: string,
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<RelayList<RelayPattern>>;
  retained(
    namespace: string,
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<RelayRetainedList>;
  connections(namespace: string, nodeId: string, signal?: AbortSignal): Promise<RelayConnection[]>;
}
