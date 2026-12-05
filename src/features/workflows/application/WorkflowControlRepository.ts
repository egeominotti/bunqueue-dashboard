export interface WorkflowRuntimeStatus {
  configured: boolean;
  ready: boolean;
  moduleName?: string;
  workflowNames: string[];
  queueName?: string;
  concurrency?: number;
  backend?: 'sqlite' | 'postgres';
  postgresNamespace?: string;
  error?: string;
  needsInitialization?: boolean;
}

export interface WorkflowSweeperHealth {
  enabled: boolean;
  lastRunAt: number | null;
  lastError: string | null;
  processedCount: number;
}

export interface WorkflowEngineHealth {
  healthy: boolean;
  backend: 'sqlite' | 'postgres';
  ready: boolean;
  closed: boolean;
  workerRunning: boolean;
  registeredWorkflows: string[];
  inFlightNodes: number;
  activeTimers: number;
  storageOk: boolean;
  storageError: string | null;
  waitSweeper: WorkflowSweeperHealth;
  recoverySweeper: WorkflowSweeperHealth;
}

export interface StartWorkflowOptions {
  idempotencyKey?: string;
  executionId?: string;
  timeoutMs?: number;
}

export interface CancelWorkflowOptions {
  reason?: string;
  compensate?: boolean;
}

export interface CancelWorkflowResult {
  cancelled: boolean;
  state: string;
}

export type WorkflowTerminalState = 'completed' | 'failed' | 'cancelled';

export interface WorkflowControlRepository {
  status(signal?: AbortSignal): Promise<WorkflowRuntimeStatus>;
  initialize(): Promise<WorkflowRuntimeStatus>;
  reload(): Promise<WorkflowRuntimeStatus>;
  health?(signal?: AbortSignal): Promise<WorkflowEngineHealth>;
  start(
    workflowName: string,
    input?: unknown,
    options?: StartWorkflowOptions
  ): Promise<{ id: string; workflowName: string; deduplicated?: boolean }>;
  cancel?(executionId: string, options?: CancelWorkflowOptions): Promise<CancelWorkflowResult>;
  signal(executionId: string, event: string, payload?: unknown): Promise<void>;
  recover(): Promise<{ running: number; waiting: number; compensating: number; total: number }>;
  resumeCompensation(executionId: string): Promise<void>;
  abandonCompensation(executionId: string): Promise<void>;
  archive(maxAgeMs: number, states: WorkflowTerminalState[]): Promise<number>;
  cleanup(maxAgeMs: number, states: WorkflowTerminalState[]): Promise<number>;
}
