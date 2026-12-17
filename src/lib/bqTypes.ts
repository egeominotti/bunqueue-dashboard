import type { BackoffObject, KeepJobsPolicy, RepeatOptions } from './bq/types';

export interface JobFull {
  id: string;
  queue?: string;
  /** First-class job name (Bunqueue protocol v3 / v2.9.3). */
  name?: string;
  data?: unknown;
  /**
   * Terminal value embedded by current job read/list endpoints. For an active or retrying job
   * Bunqueue 2.10+ returns its latest durable Observable checkpoint here instead.
   */
  returnvalue?: unknown;
  /** Most recent terminal failure message embedded by current job reads. */
  failedReason?: string;
  /** Legacy dashboard alias; new code should prefer returnvalue. */
  result?: unknown;
  /** Worker display name (WorkerOptions.name) that processed or claimed the job. */
  processedBy?: string | null;
  /** Token/cost weight for weighted rate limiting (default 1, omitted when 1). */
  weight?: number;
  priority?: number;
  createdAt?: number;
  runAt?: number;
  startedAt?: number | null;
  completedAt?: number | null;
  attempts?: number;
  /** Broker claims of this job, incremented on every handoff to a worker (Bunqueue 2.10+). */
  attemptsStarted?: number;
  /** When set, the broker fails the job unrecoverably at its next claim (Bunqueue 2.10+). */
  deferredFailure?: string | null;
  maxAttempts?: number;
  backoff?: number;
  backoffConfig?: BackoffObject | null;
  timeout?: number | null;
  ttl?: number | null;
  progress?: number;
  progressMessage?: string | null;
  stacktrace?: string[] | null;
  customId?: string | null;
  parentId?: string | null;
  childrenIds?: string[];
  dependsOn?: string[];
  tags?: string[];
  groupId?: string | null;
  cronName?: string | null;
  uniqueKey?: string | null;
  stallTimeout?: number | null;
  lifo?: boolean;
  durable?: boolean;
  manuallyParked?: boolean;
  repeat?: (RepeatOptions & { count?: number }) | null;
  deduplicationTtl?: number | null;
  deduplicationExtend?: boolean;
  deduplicationReplace?: boolean;
  deduplicationKeepLastIfActive?: boolean;
  removeOnComplete?: KeepJobsPolicy;
  removeOnFail?: KeepJobsPolicy;
  lastHeartbeat?: number;
  stallCount?: number;
  state?: string;
  timeline?: Array<{
    state: string;
    timestamp: number;
    worker?: string;
    error?: string;
    attempt?: number;
  }>;
  [key: string]: unknown;
}

export interface QueueCountsFull {
  waiting: number;
  prioritized: number;
  delayed: number;
  active: number;
  completed: number;
  failed: number;
  'waiting-children': number;
  paused: number;
  [key: string]: number;
}

/** One entry of GET /queues/summary — all queues' counts in a single call. */
export interface QueueSummaryFull {
  name: string;
  paused: boolean;
  counts: {
    waiting: number;
    prioritized: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  };
}

export interface DlqEntryFull {
  job: JobFull;
  enteredAt: number;
  reason: string;
  error: string | null;
  attempts?: Array<{
    attempt: number;
    startedAt: number;
    failedAt: number;
    reason: string;
    error: string | null;
    duration: number;
  }>;
  retryCount?: number;
  lastRetryAt?: number | null;
  nextRetryAt?: number | null;
  expiresAt?: number | null;
}

export interface DlqStatsFull {
  total: number;
  byReason: Record<string, number>;
  byQueue: Record<string, number>;
  pendingRetry: number;
  expired: number;
  oldestEntry: number | null;
  newestEntry: number | null;
}

export interface WebhookFull {
  id: string;
  url: string;
  events: string[];
  queue: string | null;
  /** Write-only upstream: list responses intentionally omit the secret. */
  secret?: string | null;
  createdAt: number;
  lastTriggered: number | null;
  successCount: number;
  failureCount: number;
  enabled: boolean;
}

export interface WorkerFull {
  id: string;
  name: string;
  queues: string[];
  concurrency: number;
  hostname: string;
  pid: number;
  status: 'active' | 'stale';
  registeredAt: number;
  lastSeen: number;
  activeJobs: number;
  processedJobs: number;
  failedJobs: number;
  currentJob: string | null;
  uptime: number;
}

export interface QueueWorkerFull {
  id: string;
  name: string;
  queues: string[];
  concurrency: number;
  registeredAt: number;
  lastSeen: number;
  activeJobs: number;
  processedJobs: number;
  failedJobs: number;
}

export interface CronFull {
  name: string;
  /** Name assigned to every job spawned by this scheduler. */
  jobName?: string;
  queue: string;
  schedule: string | null;
  repeatEvery: number | null;
  nextRun: number;
  executions: number;
  maxLimit: number | null;
  timezone: string | null;
  priority?: number;
  /** Job payload template (Bunqueue 2.10+). */
  data?: unknown;
  /** Scheduling window bounds in epoch ms; a cron past `endDate` reports `nextRun = 0`. */
  startDate?: number;
  endDate?: number;
  /** Stable `JobScheduler` key when the cron was created through `upsertJobScheduler`. */
  schedulerKey?: string;
  uniqueKey?: string | null;
  dedup?: { ttl?: number; extend?: boolean; replace?: boolean; keepLastIfActive?: boolean } | null;
  skipMissedOnRestart?: boolean;
  skipIfNoWorker?: boolean;
  preventOverlap?: boolean;
  jobOptions?: {
    maxAttempts?: number;
    backoff?: number | BackoffObject;
    timeout?: number;
    delay?: number;
    stallTimeout?: number;
    removeOnComplete?: KeepJobsPolicy;
    removeOnFail?: KeepJobsPolicy;
  } | null;
}

export interface StorageStatusFlat {
  diskFull?: boolean;
  error?: string | null;
  since?: number | null;
}

export interface StallConfig {
  enabled: boolean;
  stallInterval: number;
  maxStalls: number;
  gracePeriod: number;
}

export interface DlqConfig {
  autoRetry: boolean;
  autoRetryInterval: number;
  maxAutoRetries: number;
  maxAge: number | null;
  maxEntries: number;
}

// ---- Control agent ----
export type {
  DbStats,
  ServerConfig,
  ServerConfigSnapshot,
  ServerLogLine,
  ServerManagementMode,
  ServerRunStatus,
  ServerStatus,
} from './controlTypes';

// ---- Workflow Engine observability (persisted SQLite / PostgreSQL contract) ----
export type {
  WorkflowCompensationOutcome,
  WorkflowExecutionDetail,
  WorkflowExecutionState,
  WorkflowExecutionSummary,
  WorkflowExecutionsPage,
  WorkflowStateFilter,
  WorkflowStats,
  WorkflowStepRecord,
  WorkflowStoreKind,
} from './workflowTypes';
