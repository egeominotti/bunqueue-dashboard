import type { ServerConfig } from '../manager';
import { assertManagedTarget, type ManagedTargetPolicy } from '../managedTarget';
import type {
  ManagedRuntimeAdmission,
  ManagedRuntimeSnapshot,
} from '../server/managedRuntime';
import type { RouteResponse } from '../server/types';
import {
  RELAY_RETAINED_PREVIEW_CHARS,
  type RelayInspectorPort,
  RelayInspectorUnavailableError,
} from './types';
import {
  exactRelayQuery,
  relayRange,
  requiredRelayNodeId,
  subscriptionFilter,
  validateRelayNamespace,
} from './validation';

const NAMESPACE_ROUTE =
  /^\/relay\/([^/]+)\/(counts|nodes|subscriptions|patterns|retained|connections)$/;
const PAGE_KEYS = ['target', 'start', 'end'];

/** Read-only Relay introspection. Every route is GET; Relay mutations are not exposed. */
export async function routeRelayRequest(
  request: Request,
  pathname: string,
  method: string,
  config: ServerConfig,
  runtime: RelayInspectorPort,
  running: boolean,
  admission?: ManagedRuntimeAdmission,
  targetPolicy?: ManagedTargetPolicy
): Promise<RouteResponse | null> {
  const run = <T>(
    query: URLSearchParams,
    operation: (snapshot: ManagedRuntimeSnapshot) => Promise<T>
  ) => admitted(query, config, running, admission, targetPolicy, operation);

  if (pathname === '/relay' || pathname === '/relay/') {
    if (method !== 'GET') return readOnly();
    const query = pinnedQuery(request, config, PAGE_KEYS, targetPolicy);
    const range = relayRange(query);
    assertRunning(running);
    return run(query, async ({ config: current }) => ok(await runtime.overview(current, range)));
  }

  const match = pathname.match(NAMESPACE_ROUTE);
  if (!match) {
    if (pathname.startsWith('/relay/')) {
      return { status: 404, body: { ok: false, error: 'Unknown Relay inspector route' } };
    }
    return null;
  }
  if (method !== 'GET') return readOnly();
  const namespace = decodedNamespace(match[1]);
  const view = match[2];

  if (view === 'counts') {
    const query = pinnedQuery(request, config, ['target'], targetPolicy);
    assertRunning(running);
    return run(query, async ({ config: current }) =>
      ok({ namespace, counts: await runtime.counts(current, namespace) })
    );
  }
  if (view === 'connections') {
    const query = pinnedQuery(request, config, ['target', 'nodeId'], targetPolicy);
    const nodeId = requiredRelayNodeId(query.get('nodeId'));
    assertRunning(running);
    return run(query, async ({ config: current }) =>
      ok({ namespace, nodeId, connections: await runtime.connections(current, namespace, nodeId) })
    );
  }
  if (view === 'subscriptions') {
    const query = pinnedQuery(request, config, [...PAGE_KEYS, 'nodeId', 'pattern'], targetPolicy);
    const filter = subscriptionFilter(query);
    const range = relayRange(query);
    assertRunning(running);
    return run(query, async ({ config: current }) => {
      const list = await runtime.subscriptions(current, namespace, filter, range);
      return ok({ namespace, filter: filter ?? null, subscriptions: list.items, page: list.page });
    });
  }

  const query = pinnedQuery(request, config, PAGE_KEYS, targetPolicy);
  const range = relayRange(query);
  assertRunning(running);
  return run(query, async ({ config: current }) => {
    if (view === 'nodes') {
      const list = await runtime.nodes(current, namespace, range);
      return ok({ namespace, nodes: list.items, page: list.page });
    }
    if (view === 'patterns') {
      const list = await runtime.patterns(current, namespace, range);
      return ok({ namespace, patterns: list.items, page: list.page });
    }
    const list = await runtime.retained(current, namespace, range);
    return ok({
      namespace,
      retained: list.items,
      previewChars: RELAY_RETAINED_PREVIEW_CHARS,
      page: list.page,
    });
  });
}

function admitted<T>(
  query: URLSearchParams,
  config: ServerConfig,
  running: boolean,
  admission: ManagedRuntimeAdmission | undefined,
  targetPolicy: ManagedTargetPolicy | undefined,
  operation: (snapshot: ManagedRuntimeSnapshot) => Promise<T>
): Promise<T> {
  const execute = async (snapshot: ManagedRuntimeSnapshot) => {
    assertManagedTarget(query, snapshot.config, targetPolicy);
    assertRunning(snapshot.running);
    return operation(snapshot);
  };
  return admission ? admission(execute) : execute({ config, running });
}

function pinnedQuery(
  request: Request,
  config: ServerConfig,
  allowed: string[],
  targetPolicy?: ManagedTargetPolicy
): URLSearchParams {
  const query = exactRelayQuery(request.url, allowed);
  assertManagedTarget(query, config, targetPolicy);
  return query;
}

function decodedNamespace(value: string): string {
  try {
    return validateRelayNamespace(decodeURIComponent(value));
  } catch (error) {
    if (error instanceof URIError) throw new Error('Invalid URL-encoded Relay namespace');
    throw error;
  }
}

function assertRunning(running: boolean): void {
  if (!running) {
    throw new RelayInspectorUnavailableError(
      'Start the managed Bunqueue server before using the Relay inspector'
    );
  }
}

function readOnly(): RouteResponse {
  return {
    status: 405,
    body: { ok: false, error: 'The Relay inspector is read-only: only GET is supported' },
  };
}

function ok(body: object): RouteResponse {
  return { status: 200, body: { ok: true, ...body } };
}
