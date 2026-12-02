import { getBaseUrl } from '@/components/dashboard/stores/connectionStore';
import { agentRequest } from '@/lib/bq';
import { assertFlowOperationAllowed } from '@/lib/flowOperationPolicy';
import { decodedHttpPathSegment } from '@/lib/upstreamPaths';
import type {
  FlowInspectOperation,
  FlowOperationsRepository,
  FlowTarget,
} from '../application/FlowOperationsRepository';

export interface FlowDependenciesPageOption {
  cursor?: number;
  count?: number;
}

export interface FlowDependenciesOptions {
  processed?: FlowDependenciesPageOption;
  unprocessed?: FlowDependenciesPageOption;
}

export type FlowOperationsRepositoryWithDeps = Omit<FlowOperationsRepository, 'inspect'> & {
  inspect(
    target: FlowTarget,
    operation: FlowInspectOperation,
    signal?: AbortSignal,
    options?: FlowDependenciesOptions
  ): Promise<unknown>;
};

const jsonBody = (value: unknown, signal?: AbortSignal): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(value),
  ...(signal ? { signal } : {}),
});
const withSignal = (signal?: AbortSignal): RequestInit | undefined =>
  signal ? { signal } : undefined;

const BODYLESS_MUTATIONS = new Set([
  'removeChildDependency',
  'removeUnprocessedChildren',
  'removeDeduplicationKey',
  'retry',
  'promote',
  'remove',
]);

export const flowWaitRequestTimeout = (ttl: number) => ttl + 5_000;

export const bqFlowOperationsRepository: FlowOperationsRepositoryWithDeps = {
  create: (operation, payload) => {
    if (Object.hasOwn(payload, 'operation')) {
      throw new TypeError(
        'Flow payload must not include an "operation" field; select the FlowProducer method separately.'
      );
    }
    return agentRequest(
      `/flows/create?target=${encodeURIComponent(getBaseUrl())}`,
      jsonBody({ ...payload, operation })
    );
  },
  getFlow: (target, signal) => {
    const query = new URLSearchParams({
      id: target.id,
      queueName: target.queueName,
      target: getBaseUrl(),
    });
    if (target.depth !== undefined) query.set('depth', String(target.depth));
    if (target.maxChildren !== undefined) query.set('maxChildren', String(target.maxChildren));
    return agentRequest(`/flows/tree?${query}`, withSignal(signal));
  },
  inspect: (target, operation, signal, options) => {
    const query = new URLSearchParams({ queueName: target.queueName, target: getBaseUrl() });
    if (operation === 'getDependencies' && options) {
      if (options.processed?.cursor !== undefined) {
        query.set('processedCursor', String(options.processed.cursor));
      }
      if (options.processed?.count !== undefined) {
        query.set('processedCount', String(options.processed.count));
      }
      if (options.unprocessed?.cursor !== undefined) {
        query.set('unprocessedCursor', String(options.unprocessed.cursor));
      }
      if (options.unprocessed?.count !== undefined) {
        query.set('unprocessedCount', String(options.unprocessed.count));
      }
    }
    return agentRequest(
      `/flows/jobs/${decodedHttpPathSegment(target.id, 'Flow job ID')}/${operation}?${query}`,
      withSignal(signal)
    );
  },
  getParentResult: (parentId, signal) =>
    agentRequest(
      `/flows/results?target=${encodeURIComponent(getBaseUrl())}`,
      jsonBody({ operation: 'getParentResult', parentId }, signal)
    ),
  getParentResults: (parentIds, signal) =>
    agentRequest(
      `/flows/results?target=${encodeURIComponent(getBaseUrl())}`,
      jsonBody({ operation: 'getParentResults', parentIds }, signal)
    ),
  waitUntilFinished: (target, ttl, signal) =>
    agentRequest(
      `/flows/jobs/${decodedHttpPathSegment(target.id, 'Flow job ID')}/waitUntilFinished?${new URLSearchParams({ queueName: target.queueName, target: getBaseUrl(), ttl: String(ttl) })}`,
      withSignal(signal),
      flowWaitRequestTimeout(ttl)
    ),
  mutate: (target, operation, payload) => {
    assertFlowOperationAllowed(operation);
    return agentRequest(
      `/flows/jobs/${decodedHttpPathSegment(target.id, 'Flow job ID')}/${operation}?${new URLSearchParams({ queueName: target.queueName, target: getBaseUrl() })}`,
      BODYLESS_MUTATIONS.has(operation) ? { method: 'POST' } : jsonBody(payload ?? {})
    );
  },
};
