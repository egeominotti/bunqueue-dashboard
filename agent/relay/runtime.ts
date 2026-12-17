import { TcpConnectionPool } from 'bunqueue/client';
import { safeErrorMessage } from '../errorMessage';
import { managedConnection } from '../managedConnection';
import type { ServerConfig } from '../manager';
import {
  parseConnections,
  parseCounts,
  parseNamespaces,
  parseNodes,
  parsePatterns,
  parseRetained,
  parseSubscriptions,
} from './responses';
import {
  RelayBrokerError,
  type RelayCounts,
  RelayInspectorUnavailableError,
  type RelayInspectorPort,
  type RelayList,
  type RelayNodeConnection,
  type RelayNodeView,
  type RelayOverview,
  type RelayPatternState,
  type RelayRange,
  type RelayRetainedView,
  type RelaySubscriptionFilter,
  type RelaySubscriptionState,
} from './types';

/**
 * A raw command session. Never `new Relay(...)`: its constructor registers a
 * node with a lease and heartbeats, which would change the state being read.
 */
export type RelayCommandClient = Pick<TcpConnectionPool, 'connect' | 'send' | 'close'>;
export type RelayCommandClientFactory = (config: ServerConfig) => RelayCommandClient;
type Send = (command: Record<string, unknown>) => Promise<unknown>;

/** Serializes read-only Relay introspection and owns each dedicated TCP session. */
export class RelayInspectorRuntime implements RelayInspectorPort {
  private gate: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(private readonly createClient: RelayCommandClientFactory = defaultClient) {}

  overview(config: ServerConfig, range: RelayRange): Promise<RelayOverview> {
    return this.withSession(config, async (send) => {
      const names = parseNamespaces(await send({ cmd: 'RelayGetNamespaces' }));
      const visible = names.slice(range.start, range.end + 1);
      const counts = await Promise.all(
        visible.map(async (namespace) =>
          parseCounts(await send({ cmd: 'RelayGetCounts', namespace }))
        )
      );
      return {
        namespaces: visible.map((namespace, index) => ({ namespace, counts: counts[index] })),
        total: names.length,
        page: { ...range, hasMore: names.length > range.end + 1 },
      };
    });
  }

  counts(config: ServerConfig, namespace: string): Promise<RelayCounts> {
    return this.withSession(config, async (send) =>
      parseCounts(await send({ cmd: 'RelayGetCounts', namespace }))
    );
  }

  nodes(
    config: ServerConfig,
    namespace: string,
    range: RelayRange
  ): Promise<RelayList<RelayNodeView>> {
    return this.page(config, range, { cmd: 'RelayGetNodes', namespace }, parseNodes);
  }

  subscriptions(
    config: ServerConfig,
    namespace: string,
    filter: RelaySubscriptionFilter | undefined,
    range: RelayRange
  ): Promise<RelayList<RelaySubscriptionState>> {
    return this.page(
      config,
      range,
      { cmd: 'RelayGetSubscriptions', namespace, ...(filter ? { filter } : {}) },
      parseSubscriptions
    );
  }

  patterns(
    config: ServerConfig,
    namespace: string,
    range: RelayRange
  ): Promise<RelayList<RelayPatternState>> {
    return this.page(config, range, { cmd: 'RelayGetPatterns', namespace }, parsePatterns);
  }

  retained(
    config: ServerConfig,
    namespace: string,
    range: RelayRange
  ): Promise<RelayList<RelayRetainedView>> {
    return this.page(config, range, { cmd: 'RelayGetRetained', namespace }, parseRetained);
  }

  connections(
    config: ServerConfig,
    namespace: string,
    nodeId: string
  ): Promise<RelayNodeConnection[]> {
    return this.withSession(config, async (send) =>
      parseConnections(await send({ cmd: 'RelayGetNodeConnections', namespace, nodeId }))
    );
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.gate;
  }

  /** Ask for one row past the page so `hasMore` is exact without a second count query. */
  private page<T>(
    config: ServerConfig,
    range: RelayRange,
    command: Record<string, unknown>,
    parse: (reply: unknown, maxRows: number) => T[]
  ): Promise<RelayList<T>> {
    const size = range.end - range.start + 1;
    return this.withSession(config, async (send) => {
      const rows = parse(await send({ ...command, start: range.start, end: range.end + 1 }), size + 1);
      return { items: rows.slice(0, size), page: { ...range, hasMore: rows.length > size } };
    });
  }

  private withSession<T>(config: ServerConfig, operation: (send: Send) => Promise<T>): Promise<T> {
    return this.serial(async () => {
      const client = this.createClient(config);
      try {
        try {
          await client.connect();
        } catch (error) {
          throw new RelayBrokerError(
            `Could not open a TCP session to the managed Bunqueue server: ${safeErrorMessage(error)}`
          );
        }
        return await operation((command) => client.send(command));
      } finally {
        client.close();
      }
    });
  }

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const closedError = () =>
      new RelayInspectorUnavailableError('Relay inspector runtime is closed');
    if (this.closed) return Promise.reject(closedError());
    const runIfOpen = (): Promise<T> => (this.closed ? Promise.reject(closedError()) : operation());
    const result = this.gate.then(runIfOpen, runIfOpen);
    this.gate = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }
}

function defaultClient(config: ServerConfig): RelayCommandClient {
  return new TcpConnectionPool({
    ...managedConnection(config),
    poolSize: 1,
    autoReconnect: false,
    commandTimeout: 10_000,
  });
}
