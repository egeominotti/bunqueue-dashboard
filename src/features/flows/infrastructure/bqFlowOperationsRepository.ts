import { getBaseUrl } from '@/components/dashboard/stores/connectionStore';
import { agentRequest } from '@/lib/bq';
import { assertFlowOperationAllowed } from '@/lib/flowOperationPolicy';
import type { FlowOperationsRepository } from '../application/FlowOperationsRepository';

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

export const bqFlowOperationsRepository: FlowOperationsRepository = {
  create: (operation, payload) =>
    agentRequest(
      `/flows/create?target=${encodeURIComponent(getBaseUrl())}`,
      jsonBody({ operation, ...payload })
    ),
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
  inspect: (target, operation, signal) =>
    agentRequest(
      `/flows/jobs/${encodeURIComponent(target.id)}/${operation}?${new URLSearchParams({ queueName: target.queueName, target: getBaseUrl() })}`,
      withSignal(signal)
    ),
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
      `/flows/jobs/${encodeURIComponent(target.id)}/waitUntilFinished?${new URLSearchParams({ queueName: target.queueName, target: getBaseUrl(), ttl: String(ttl) })}`,
      withSignal(signal),
      flowWaitRequestTimeout(ttl)
    ),
  mutate: (target, operation, payload) => {
    assertFlowOperationAllowed(operation);
    return agentRequest(
      `/flows/jobs/${encodeURIComponent(target.id)}/${operation}?${new URLSearchParams({ queueName: target.queueName, target: getBaseUrl() })}`,
      BODYLESS_MUTATIONS.has(operation) ? { method: 'POST' } : jsonBody(payload ?? {})
    );
  },
};
