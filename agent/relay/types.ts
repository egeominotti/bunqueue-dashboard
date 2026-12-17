import type {
  RelayCounts,
  RelayNodeConnection,
  RelayPatternState,
  RelaySubscriptionFilter,
  RelaySubscriptionState,
} from 'bunqueue/client';
import type { ServerConfig } from '../manager';

export type {
  RelayCounts,
  RelayNodeConnection,
  RelayPatternState,
  RelaySubscriptionFilter,
  RelaySubscriptionState,
};

/** Retained message bodies can reach the broker's message cap, so only a preview leaves the agent. */
export const RELAY_RETAINED_PREVIEW_CHARS = 1024;
/** One page of any Relay list holds at most this many rows. */
export const RELAY_MAX_PAGE_SIZE = 100;

export interface RelayRange {
  start: number;
  end: number;
}

export interface RelayPage extends RelayRange {
  /** True when the broker holds at least one row after `end`. */
  hasMore: boolean;
}

export interface RelayNodeInfoView {
  name: string | null;
  host: string | null;
  pid: number | null;
  version: string | null;
}

export interface RelayNodeView {
  id: string;
  info: RelayNodeInfoView;
  registeredAt: number;
  leaseUntil: number;
  /** Bunqueue omits it before the first heartbeat and once the lease has expired. */
  lastHeartbeat: number | null;
  backlog: number;
  dropped: number;
  subscriptions: number;
}

export interface RelayRetainedView {
  topic: string;
  mid: string;
  ts: number;
  expiresAt: number;
  /** At most `RELAY_RETAINED_PREVIEW_CHARS` UTF-16 code units of the serialized data. */
  preview: string;
  /** UTF-8 size of the full serialized data held by the broker. */
  bytes: number;
  truncated: boolean;
}

export interface RelayNamespaceSummary {
  namespace: string;
  counts: RelayCounts;
}

export interface RelayOverview {
  namespaces: RelayNamespaceSummary[];
  /** Every active namespace the broker reported, not only this page. */
  total: number;
  page: RelayPage;
}

export interface RelayList<T> {
  items: T[];
  page: RelayPage;
}

export interface RelayInspectorPort {
  overview(config: ServerConfig, range: RelayRange): Promise<RelayOverview>;
  counts(config: ServerConfig, namespace: string): Promise<RelayCounts>;
  nodes(config: ServerConfig, namespace: string, range: RelayRange): Promise<RelayList<RelayNodeView>>;
  subscriptions(
    config: ServerConfig,
    namespace: string,
    filter: RelaySubscriptionFilter | undefined,
    range: RelayRange
  ): Promise<RelayList<RelaySubscriptionState>>;
  patterns(
    config: ServerConfig,
    namespace: string,
    range: RelayRange
  ): Promise<RelayList<RelayPatternState>>;
  retained(
    config: ServerConfig,
    namespace: string,
    range: RelayRange
  ): Promise<RelayList<RelayRetainedView>>;
  connections(
    config: ServerConfig,
    namespace: string,
    nodeId: string
  ): Promise<RelayNodeConnection[]>;
  close(): Promise<void>;
}

/** The managed server is stopped or the runtime is closing: nothing was sent to Bunqueue. */
export class RelayInspectorUnavailableError extends Error {}

/** Bunqueue refused a Relay command or answered with a shape this agent does not accept. */
export class RelayBrokerError extends Error {}
