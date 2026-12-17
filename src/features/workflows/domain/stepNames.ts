import type { WorkflowExecutionDetail, WorkflowStepRecord } from '@/lib/bqTypes';

// Workflow Engine reserves `__*` step names for its own bookkeeping; a timed
// waitFor persists its budget as `__waitFor:<event>`.
const WAIT_PREFIX = '__waitFor:';

/** How a persisted step record reads: engine bookkeeping by meaning, user steps by name. */
export function stepLabel(name: string): { label: string; internal: boolean } {
  if (name.startsWith(WAIT_PREFIX)) {
    return { label: `Wait for signal "${name.slice(WAIT_PREFIX.length)}"`, internal: true };
  }
  if (name.startsWith('__')) return { label: name.slice(2), internal: true };
  return { label: name, internal: false };
}

/** Completed user steps out of all user steps; engine bookkeeping is not a step. */
export function userStepProgress(steps: Readonly<Record<string, WorkflowStepRecord>>): {
  completed: number;
  total: number;
} {
  let completed = 0;
  let total = 0;
  for (const [name, step] of Object.entries(steps)) {
    if (stepLabel(name).internal) continue;
    total += 1;
    if (step.status === 'completed') completed += 1;
  }
  return { completed, total };
}

/**
 * The signal a parked execution waits for, when the store records it: the
 * execution metadata, or the running budget record of a timed waitFor. An
 * untimed wait persists no event name, so this stays undefined instead of
 * guessing from a definition that may have changed since the run started.
 */
export function awaitedSignal(
  execution: Pick<WorkflowExecutionDetail, 'state' | 'steps' | 'waitEvent'>
): string | undefined {
  if (execution.waitEvent) return execution.waitEvent;
  if (execution.state !== 'waiting') return undefined;
  for (const [name, step] of Object.entries(execution.steps)) {
    if (name.startsWith(WAIT_PREFIX) && step.status === 'running') {
      return name.slice(WAIT_PREFIX.length);
    }
  }
  return undefined;
}
