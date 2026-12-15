export interface DbFilter {
  column: string;
  op: 'contains' | 'eq' | 'ne';
  value: string;
}

export type DbRowId = number | string;

export interface DbRowsPage {
  ok: boolean;
  table: string;
  columns: string[];
  rows: unknown[][];
  rowids: (DbRowId | null)[];
  truncatedCells: boolean[][];
  total: number;
  limit: number;
  offset: number;
  orderBy: string | null;
  dir: 'asc' | 'desc';
  filter: DbFilter | null;
}

export interface DbExportRequest {
  table: string;
  orderBy?: string;
  dir: 'asc' | 'desc';
  filter?: DbFilter;
}

export type DbExportCap = 'rows' | 'bytes' | null;

export interface DbCsvExportResult {
  table: string;
  content: Uint8Array<ArrayBuffer>;
  rowCount: number;
  bytes: number;
  cap: DbExportCap;
}

export interface KeepJobs {
  age?: number;
  count?: number;
  limit?: number;
}

export type KeepJobsPolicy = boolean | number | KeepJobs;

export interface BackoffObject {
  type: 'fixed' | 'exponential' | (string & {});
  delay: number;
  maxDelay?: number;
  jitter?: number;
}

export type Backoff = number | BackoffObject;

/** Bunqueue 2.9.23 RepeatConfig: interval (`every`) and/or cron (`pattern`). */
export interface RepeatOptions {
  every?: number;
  pattern?: string;
  limit?: number;
  tz?: string;
  startDate?: number | string;
  endDate?: number | string;
  immediately?: boolean;
  offset?: number;
  jobId?: string;
}

export interface DedupOptions {
  ttl?: number;
  extend?: boolean;
  replace?: boolean;
  keepLastIfActive?: boolean;
}

export interface JobStreamChunk {
  seq: number;
  event: string;
  data: unknown;
  timestamp: number;
}

export interface JobStreamSnapshot {
  chunks: JobStreamChunk[];
  closed: boolean;
  state?: string;
  result?: unknown;
  error?: string;
  truncated: boolean;
}

export interface HeapMB {
  heapUsed: number;
  heapTotal: number;
  rss: number;
}

export interface AddJobBody {
  name?: string;
  data: unknown;
  priority?: number;
  delay?: number;
  maxAttempts?: number;
  backoff?: Backoff;
  timeout?: number;
  jobId?: string;
  weight?: number;
  removeOnComplete?: KeepJobsPolicy;
  removeOnFail?: KeepJobsPolicy;
  durable?: boolean;
  ttl?: number;
  uniqueKey?: string;
  lifo?: boolean;
  tags?: string[];
  groupId?: string;
  /** Atomic pending-depth admission cap for a group (Bunqueue 2.9.3). */
  groupMaxSize?: number;
  dependsOn?: string[];
  repeat?: RepeatOptions;
}

export interface BulkJobBody extends AddJobBody {
  stallTimeout?: number;
  dedup?: DedupOptions;
  stackTraceLimit?: number;
  timestamp?: number;
}

export interface CronJobOptions {
  maxAttempts?: number;
  backoff?: Backoff;
  timeout?: number;
  delay?: number;
  stallTimeout?: number;
  removeOnComplete?: KeepJobsPolicy;
  removeOnFail?: KeepJobsPolicy;
}

export interface CreateCronBody {
  name: string;
  jobName?: string;
  queue: string;
  data?: unknown;
  schedule?: string;
  repeatEvery?: number;
  priority?: number;
  timezone?: string;
  skipIfNoWorker?: boolean;
  preventOverlap?: boolean;
  maxLimit?: number;
  immediately?: boolean;
  skipMissedOnRestart?: boolean;
  uniqueKey?: string;
  dedup?: DedupOptions;
  jobOptions?: CronJobOptions;
}

export interface AddWebhookBody {
  url: string;
  events: string[];
  queue?: string;
  secret?: string;
}

export const WEBHOOK_EVENTS = [
  'job.pushed',
  'job.started',
  'job.completed',
  'job.failed',
  'job.progress',
] as const;
