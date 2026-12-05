import { getBaseUrl } from '@/components/dashboard/stores/connectionStore';
import { agentRequest } from '@/lib/bq';
import { decodedHttpPathSegment } from '@/lib/upstreamPaths';
import type {
  CancelWorkflowResult,
  WorkflowControlRepository,
  WorkflowEngineHealth,
  WorkflowRuntimeStatus,
} from '../application/WorkflowControlRepository';

interface Envelope<T> {
  ok: true;
  result: T;
}

const route = (path: string) => `${path}?target=${encodeURIComponent(getBaseUrl())}`;
const post = (value?: unknown): RequestInit => ({
  method: 'POST',
  headers: value === undefined ? undefined : { 'Content-Type': 'application/json' },
  body: value === undefined ? undefined : JSON.stringify(value),
});

async function result<T>(path: string, init?: RequestInit): Promise<T> {
  return (await agentRequest<Envelope<T>>(route(path), init)).result;
}

export const bqWorkflowControlRepository: WorkflowControlRepository = {
  status: (signal) =>
    result<WorkflowRuntimeStatus>('/workflows/runtime', signal ? { signal } : undefined),
  initialize: () => result<WorkflowRuntimeStatus>('/workflows/runtime/initialize', post()),
  reload: () => result<WorkflowRuntimeStatus>('/workflows/runtime/reload', post()),
  health: (signal) =>
    result<WorkflowEngineHealth>('/workflows/runtime/health', signal ? { signal } : undefined),
  start: async (workflowName, input, options) => {
    const body: Record<string, unknown> = { workflowName, input };
    if (options?.idempotencyKey) body.idempotencyKey = options.idempotencyKey;
    if (options?.executionId) body.executionId = options.executionId;
    if (options?.timeoutMs !== undefined) body.timeoutMs = options.timeoutMs;
    return (
      await result<{ run: { id: string; workflowName: string; deduplicated?: boolean } }>(
        '/workflows/start',
        post(body)
      )
    ).run;
  },
  cancel: (executionId, options) =>
    result<CancelWorkflowResult>(
      `/workflows/${decodedHttpPathSegment(executionId, 'Workflow execution id')}/cancel`,
      post(options)
    ),
  signal: async (executionId, event, payload) => {
    await result(
      `/workflows/${decodedHttpPathSegment(executionId, 'Workflow execution id')}/signal`,
      post({ event, payload })
    );
  },
  recover: async () =>
    (await result<{ recovered: ReturnTypeShape }>('/workflows/recover', post())).recovered,
  resumeCompensation: async (executionId) => {
    await result(
      `/workflows/${decodedHttpPathSegment(executionId, 'Workflow execution id')}/resume-compensation`,
      post()
    );
  },
  abandonCompensation: async (executionId) => {
    await result(
      `/workflows/${decodedHttpPathSegment(executionId, 'Workflow execution id')}/abandon-compensation`,
      post()
    );
  },
  archive: async (maxAgeMs, states) =>
    (await result<{ affected: number }>('/workflows/archive', post({ maxAgeMs, states }))).affected,
  cleanup: async (maxAgeMs, states) =>
    (await result<{ affected: number }>('/workflows/cleanup', post({ maxAgeMs, states }))).affected,
};

type ReturnTypeShape = {
  running: number;
  waiting: number;
  compensating: number;
  total: number;
};
