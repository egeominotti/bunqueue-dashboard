import type {
  WorkflowExecutionSummary,
  WorkflowStateFilter,
  WorkflowStoreKind,
} from '@/lib/bqTypes';

export interface WorkflowSection {
  id: 'overview' | 'executions' | 'waiting' | 'compensation' | 'archive';
  label: string;
  description: string;
  kind: WorkflowStoreKind;
  state: WorkflowStateFilter | '';
  lockKind?: boolean;
  lockState?: boolean;
}

export const WORKFLOW_SECTIONS: Readonly<Record<string, WorkflowSection>> = {
  '/workflows': {
    id: 'overview',
    label: 'Overview',
    description: 'The complete durable command center for Bunqueue Workflow Engine.',
    kind: 'active',
    state: '',
  },
  '/workflows/executions': {
    id: 'executions',
    label: 'Executions',
    description: 'Inspect every active execution, step record, decision, and nested run.',
    kind: 'active',
    state: '',
  },
  '/workflows/waiting': {
    id: 'waiting',
    label: 'Waiting & Signals',
    description: 'Focus on parked executions and their durable signal payloads.',
    kind: 'active',
    state: 'waiting',
    lockKind: true,
    lockState: true,
  },
  '/workflows/compensation': {
    id: 'compensation',
    label: 'Compensation',
    description:
      'Sagas whose compensation is running or stuck. Finished rollbacks stay in Executions.',
    kind: 'active',
    state: 'compensation',
    lockKind: true,
    lockState: true,
  },
  '/workflows/archive': {
    id: 'archive',
    label: 'Archive',
    description: 'Audit terminal executions retained by Workflow Engine archival.',
    kind: 'archive',
    state: '',
    lockKind: true,
  },
};

export function workflowSectionFor(pathname: string): WorkflowSection {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return WORKFLOW_SECTIONS[normalized] ?? WORKFLOW_SECTIONS['/workflows'];
}

export interface WorkflowSelection {
  id: string;
  source: 'page' | 'link';
}

/** Keep explicit parent/child inspection stable, but never retain a vanished page row. */
export function reconcileWorkflowSelection(
  current: WorkflowSelection | null,
  rows: readonly Pick<WorkflowExecutionSummary, 'id'>[]
): WorkflowSelection | null {
  if (current?.source === 'link') return current;
  if (current && rows.some((row) => row.id === current.id)) return current;
  return rows[0] ? { id: rows[0].id, source: 'page' } : null;
}

/** "1 execution", "2 executions": counts in workflow copy. */
export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Executions that can still change: the active store also keeps terminal rows. */
export function openExecutionCount(states: Readonly<Record<string, number>>): number {
  return (['running', 'waiting', 'compensating', 'compensation-stuck'] as const).reduce(
    (total, state) => total + (Number.isFinite(states[state]) ? states[state]! : 0),
    0
  );
}

/** Empty-page copy that names only the filters the section actually offers. */
export function workflowEmptyCopy(
  section: WorkflowSection['id'],
  filters: { workflowName: string; state: string }
): { title: string; hint: string } {
  const byWorkflow = filters.workflowName !== '';
  const clearWorkflow = 'Clear the workflow filter to include every workflow.';
  switch (section) {
    case 'waiting':
      return {
        title: 'No execution is waiting for a signal',
        hint: byWorkflow ? clearWorkflow : 'Executions parked on a signal or timer appear here.',
      };
    case 'compensation':
      return {
        title: 'No execution needs compensation',
        hint: byWorkflow
          ? clearWorkflow
          : 'Failed sagas with running or parked compensation appear here.',
      };
    case 'archive':
      return {
        title: 'No archived records match',
        hint:
          byWorkflow || filters.state !== ''
            ? 'Change the workflow or outcome filter.'
            : 'Terminal executions appear here after an archive run.',
      };
    default:
      return {
        title: 'No executions match these filters',
        hint: 'Change the store, workflow, or state filter.',
      };
  }
}
