import type {
  WorkflowExecutionDetail,
  WorkflowExecutionSummary,
  WorkflowExecutionsPage,
  WorkflowStateFilter,
  WorkflowStats,
  WorkflowStoreKind,
} from '@/lib/bqTypes';

export interface WorkflowListQuery {
  kind: WorkflowStoreKind;
  workflowName?: string;
  state?: WorkflowStateFilter;
  limit: number;
  offset: number;
}

export interface WorkflowRepository {
  stats(signal?: AbortSignal): Promise<WorkflowStats>;
  list(query: WorkflowListQuery, signal?: AbortSignal): Promise<WorkflowExecutionsPage>;
  get(
    id: string,
    kind: WorkflowStoreKind,
    signal?: AbortSignal
  ): Promise<{ ok: boolean; execution: WorkflowExecutionDetail }>;
}

export interface WorkflowSnapshot {
  stats: WorkflowStats;
  page: WorkflowExecutionsPage;
}

const ATTENTION_STATES = ['waiting', 'failed', 'compensation-stuck'] as const;

export async function loadWorkflowSnapshot(
  repository: WorkflowRepository,
  query: WorkflowListQuery,
  signal?: AbortSignal
): Promise<WorkflowSnapshot> {
  const [stats, page] = await Promise.all([
    repository.stats(signal),
    repository.list(query, signal),
  ]);
  return { stats, page };
}

/**
 * Load a bounded, truthful overview. Each attention state is queried directly,
 * so unrelated recent runs can never hide an older execution that needs an
 * operator. Per-state totals remain exact while the merged list stays bounded.
 */
export async function loadWorkflowOverviewSnapshot(
  repository: WorkflowRepository,
  limit: number,
  signal?: AbortSignal
): Promise<WorkflowSnapshot> {
  const stats = await repository.stats(signal);
  const activeStates = stats.available
    ? ATTENTION_STATES.filter((state) => (stats.states[state] ?? 0) > 0)
    : [];
  if (activeStates.length === 0) {
    return {
      stats,
      page: {
        ok: stats.ok ?? true,
        available: stats.available,
        executions: [],
        total: 0,
        limit,
        offset: 0,
      },
    };
  }
  const pages = await Promise.all(
    activeStates.map((state) =>
      repository.list({ kind: 'active', state, limit, offset: 0 }, signal)
    )
  );
  const deduped = new Map<string, WorkflowExecutionSummary>();
  for (const page of pages) {
    for (const execution of page.executions) {
      const prior = deduped.get(execution.id);
      if (!prior || execution.updatedAt >= prior.updatedAt) deduped.set(execution.id, execution);
    }
  }
  const executions = [...deduped.values()].sort(compareNewestExecution).slice(0, limit);
  return {
    stats,
    page: {
      ok: pages.every((page) => page.ok),
      available: pages.every((page) => page.available),
      executions,
      total: pages.reduce((total, page) => total + page.total, 0),
      limit,
      offset: 0,
    },
  };
}

function compareNewestExecution(
  left: WorkflowExecutionSummary,
  right: WorkflowExecutionSummary
): number {
  return right.createdAt - left.createdAt || right.id.localeCompare(left.id);
}
