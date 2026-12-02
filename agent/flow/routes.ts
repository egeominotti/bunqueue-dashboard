import { assertFlowOperationAllowed } from '../../shared/flowOperationPolicy';
import type { ServerConfig } from '../manager';
import { assertManagedTarget, type ManagedTargetPolicy } from '../managedTarget';
import type {
  ManagedRuntimeAdmission,
  ManagedRuntimeSnapshot,
} from '../server/managedRuntime';
import { assertNoFlowBody, readFlowJsonBody } from './validation';
import {
  createFlow,
  inspectFlowJob,
  mutateFlowJob,
  readParentResults,
  readFlow,
  waitForFlowJob,
} from './service';
import type {
  FlowDependenciesOptions,
  FlowInspectOperation,
  FlowMutationOperation,
} from './types';

export interface FlowOperationsPort {
  create: typeof createFlow;
  inspect: typeof inspectFlowJob;
  mutate: typeof mutateFlowJob;
  parentResults: typeof readParentResults;
  read: typeof readFlow;
  wait: typeof waitForFlowJob;
}

export interface FlowRouteDependencies {
  admission?: ManagedRuntimeAdmission;
  operations?: FlowOperationsPort;
  targetPolicy?: ManagedTargetPolicy;
  shutdownSignal?: AbortSignal;
}

const DEFAULT_OPERATIONS: FlowOperationsPort = {
  create: createFlow,
  inspect: inspectFlowJob,
  mutate: mutateFlowJob,
  parentResults: readParentResults,
  read: readFlow,
  wait: waitForFlowJob,
};

export interface FlowRouteResponse {
  status: number;
  body: Record<string, unknown>;
}

const INSPECTIONS = new Set<FlowInspectOperation>([
  'getState',
  'isWaiting',
  'isActive',
  'isDelayed',
  'isCompleted',
  'isFailed',
  'isWaitingChildren',
  'toJSON',
  'asJSON',
  'getChildrenValues',
  'getDependencies',
  'getDependenciesCount',
  'getFailedChildrenValues',
  'getIgnoredChildrenFailures',
]);
const MUTATIONS = new Set<FlowMutationOperation>([
  'removeChildDependency',
  'removeUnprocessedChildren',
  'updateData',
  'updateProgress',
  'log',
  'changeDelay',
  'changePriority',
  'clearLogs',
  'removeDeduplicationKey',
  'retry',
  'promote',
  'remove',
]);
const MUTATIONS_WITH_BODY = new Set<FlowMutationOperation>([
  'updateData',
  'updateProgress',
  'log',
  'changeDelay',
  'changePriority',
  'clearLogs',
]);

export async function routeFlowRequest(
  request: Request,
  pathname: string,
  method: string,
  config: ServerConfig,
  serverRunning = true,
  dependencies: FlowRouteDependencies = {}
): Promise<FlowRouteResponse | null> {
  if (isFlowRoute(pathname, method) && !serverRunning) {
    throw new Error('Start the managed Bunqueue server before Flow operations.');
  }
  if (pathname === '/flows/create' && method === 'POST') {
    const query = exactQuery(request.url, ['target']);
    assertManagedTarget(query, config, dependencies.targetPolicy);
    const body = await readFlowJsonBody(request);
    return success(
      await admitted(query, config, serverRunning, dependencies, ({ config: current }) =>
        operations(dependencies).create(current, body)
      )
    );
  }
  if (pathname === '/flows/tree' && method === 'GET') {
    const query = exactQuery(request.url, ['id', 'queueName', 'depth', 'maxChildren', 'target']);
    assertManagedTarget(query, config, dependencies.targetPolicy);
    const target = {
      id: required(query, 'id'),
      queueName: required(query, 'queueName'),
      depth: optionalInteger(query, 'depth'),
      maxChildren: optionalInteger(query, 'maxChildren'),
    };
    return success(
      await admitted(query, config, serverRunning, dependencies, ({ config: current }) =>
        operations(dependencies).read(current, target)
      )
    );
  }
  if (pathname === '/flows/results' && method === 'POST') {
    const query = exactQuery(request.url, ['target']);
    assertManagedTarget(query, config, dependencies.targetPolicy);
    const body = await readFlowJsonBody(request);
    return success(
      await admitted(query, config, serverRunning, dependencies, ({ config: current }) =>
        operations(dependencies).parentResults(current, body)
      )
    );
  }
  const match = pathname.match(/^\/flows\/jobs\/([^/]+)\/([^/]+)$/);
  if (!match) return null;
  const operation = match[2];
  const allowedQuery =
    operation === 'waitUntilFinished'
      ? ['queueName', 'target', 'ttl']
      : method === 'GET' && operation === 'getDependencies'
        ? [
            'queueName',
            'target',
            'processedCursor',
            'processedCount',
            'unprocessedCursor',
            'unprocessedCount',
          ]
        : ['queueName', 'target'];
  const query = exactQuery(request.url, allowedQuery);
  assertManagedTarget(query, config, dependencies.targetPolicy);
  const target = { id: decodeSegment(match[1], 'job id'), queueName: required(query, 'queueName') };
  if (method === 'GET' && operation === 'waitUntilFinished') {
    const ttl = requiredInteger(query, 'ttl', 1, 60_000);
    const signal = dependencies.shutdownSignal
      ? AbortSignal.any([request.signal, dependencies.shutdownSignal])
      : request.signal;
    return success(
      await admitted(query, config, serverRunning, dependencies, ({ config: current }) =>
        operations(dependencies).wait(current, target, ttl, signal)
      )
    );
  }
  if (method === 'GET' && INSPECTIONS.has(operation as FlowInspectOperation)) {
    const depOptions = operation === 'getDependencies' ? parseDependenciesOptions(query) : undefined;
    return success(
      await admitted(query, config, serverRunning, dependencies, ({ config: current }) =>
        operations(dependencies).inspect(
          current,
          target,
          operation as FlowInspectOperation,
          depOptions
        )
      )
    );
  }
  if (method === 'POST' && MUTATIONS.has(operation as FlowMutationOperation)) {
    const mutation = operation as FlowMutationOperation;
    if (!MUTATIONS_WITH_BODY.has(mutation)) assertNoFlowBody(request);
    assertFlowOperationAllowed(mutation);
    const payload = MUTATIONS_WITH_BODY.has(mutation) ? await readFlowJsonBody(request) : {};
    return success(
      await admitted(query, config, serverRunning, dependencies, ({ config: current }) =>
        operations(dependencies).mutate(current, target, mutation, payload)
      )
    );
  }
  return { status: 404, body: { ok: false, error: 'Unknown flow operation' } };
}

function admitted<T>(
  query: URLSearchParams,
  config: ServerConfig,
  running: boolean,
  dependencies: FlowRouteDependencies,
  operation: (snapshot: ManagedRuntimeSnapshot) => Promise<T>
): Promise<T> {
  const execute = async (snapshot: ManagedRuntimeSnapshot) => {
    assertManagedTarget(query, snapshot.config, dependencies.targetPolicy);
    assertRunning(snapshot.running);
    return operation(snapshot);
  };
  return dependencies.admission
    ? dependencies.admission(execute)
    : execute({ config, running });
}

function operations(dependencies: FlowRouteDependencies): FlowOperationsPort {
  return dependencies.operations ?? DEFAULT_OPERATIONS;
}

function assertRunning(running: boolean): void {
  if (!running) throw new Error('Start the managed Bunqueue server before Flow operations.');
}

function isFlowRoute(pathname: string, method: string): boolean {
  if (method === 'GET' && pathname === '/flows/tree') return true;
  if (method === 'POST' && ['/flows/create', '/flows/results'].includes(pathname)) return true;
  return (
    (method === 'GET' || method === 'POST') &&
    /^\/flows\/jobs\/[^/]+\/[^/]+$/.test(pathname)
  );
}

function success(value: unknown): FlowRouteResponse {
  return { status: 200, body: { ok: true, result: value } };
}

function exactQuery(url: string, allowed: string[]): URLSearchParams {
  const query = new URL(url).searchParams;
  for (const key of query.keys()) {
    if (!allowed.includes(key)) throw new Error(`Unknown flow option: ${key}`);
    if (query.getAll(key).length !== 1) throw new Error(`Duplicate flow option: ${key}`);
  }
  return query;
}

function required(query: URLSearchParams, key: string): string {
  const value = query.get(key);
  if (!value) throw new Error(`Flow ${key} is required`);
  return value;
}

function pageSlice(query: URLSearchParams, prefix: 'processed' | 'unprocessed') {
  const cursor = optionalInteger(query, `${prefix}Cursor`, Number.MAX_SAFE_INTEGER);
  const count = optionalInteger(query, `${prefix}Count`, 1000);
  if (cursor === undefined && count === undefined) return undefined;
  return { ...(cursor !== undefined ? { cursor } : {}), ...(count !== undefined ? { count } : {}) };
}

function parseDependenciesOptions(query: URLSearchParams): FlowDependenciesOptions | undefined {
  const processed = pageSlice(query, 'processed');
  const unprocessed = pageSlice(query, 'unprocessed');
  if (!processed && !unprocessed) return undefined;
  return { ...(processed ? { processed } : {}), ...(unprocessed ? { unprocessed } : {}) };
}

function optionalInteger(query: URLSearchParams, key: string, max = 500): number | undefined {
  const raw = query.get(key);
  if (raw === null) return undefined;
  if (!/^\d+$/.test(raw)) throw new Error(`Flow ${key} must be a non-negative integer`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) throw new Error(`Flow ${key} must be a safe integer`);
  if (value > max) throw new Error(`Flow ${key} must be at most ${max}`);
  return value;
}

function decodeSegment(raw: string, label: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new Error(`Invalid URL-encoded flow ${label}`);
  }
}

function requiredInteger(
  query: URLSearchParams,
  key: string,
  minimum: number,
  maximum: number
): number {
  const raw = required(query, key);
  if (!/^\d+$/.test(raw)) throw new Error(`Flow ${key} must be an integer`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`Flow ${key} must be from ${minimum} to ${maximum}`);
  }
  return value;
}
