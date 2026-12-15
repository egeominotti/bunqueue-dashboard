// ---- Workflow Engine observability (persisted SQLite / PostgreSQL contract) ----
export type WorkflowExecutionState =
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'compensating'
  | 'compensation-stuck';

export type WorkflowStoreKind = 'active' | 'archive';
export type WorkflowStateFilter = WorkflowExecutionState | 'compensation';

export interface WorkflowExecutionSummary {
  id: string;
  workflowName: string;
  state: WorkflowExecutionState;
  currentNodeIndex: number;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number;
  rollbackStatus?: string;
  failureReason?: string;
  parentExecutionId?: string;
  definitionHash?: string;
  idempotencyKey?: string;
  deadlineAt?: number;
  cancelled?: boolean;
  needsRollback?: boolean;
  waitEvent?: string;
  sleepWakeAt?: number;
}

export interface WorkflowCompensationOutcome {
  status: 'compensated' | 'compensation-failed' | 'compensation-skipped';
  at: number;
  error?: string;
}

export interface WorkflowStepRecord {
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: unknown;
  error?: string;
  startedAt?: number;
  completedAt?: number;
  attempts?: number;
  compensatable?: boolean;
  loopItem?: unknown;
  loopIndex?: number;
  compensation?: WorkflowCompensationOutcome;
  idempotencyKey?: string;
  childExecutionId?: string;
  occurrence?: number;
  wakeAt?: number;
}

export interface WorkflowExecutionDetail extends WorkflowExecutionSummary {
  input: unknown;
  steps: Record<string, WorkflowStepRecord>;
  resolvedSteps?: string[];
  signals: Record<string, unknown>;
  decisions?: Record<string, unknown>;
  committedAt?: number;
}

export interface WorkflowStats {
  ok: boolean;
  available: boolean;
  activeTotal: number;
  archiveTotal: number;
  states: Record<Exclude<WorkflowExecutionState, 'cancelled'>, number> & { cancelled?: number };
  workflowNames: string[];
}

export interface WorkflowExecutionsPage {
  ok: boolean;
  available: boolean;
  executions: WorkflowExecutionSummary[];
  total: number;
  limit: number;
  offset: number;
}
