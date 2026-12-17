import type {
  CronInfo,
  DlqEntry,
  OverviewResponse,
  QueueSummary,
  QueuesResponse,
  StorageStatus,
  WorkerInfo,
} from '@/lib/types';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
function fail(label: string): never {
  throw new Error(`Malformed ${label} response.`);
}
const assertOk = (v: unknown, label: string) => (!isRecord(v) || v.ok !== true ? fail(label) : v);
const reqRecord = (v: unknown, label: string) => (isRecord(v) ? v : fail(label));
const reqNum = (r: Record<string, unknown>, k: string, l: string) => (isNum(r[k]) ? r[k] : fail(l));
const reqInt = (r: Record<string, unknown>, k: string, l: string) => (isInt(r[k]) ? r[k] : fail(l));

function parseWorkersList(value: unknown, label: string): WorkerInfo[] {
  if (!Array.isArray(value)) fail(label);
  return value.map((item) => {
    const r = reqRecord(item, label);
    if (typeof r.id !== 'string' || !r.id || !Array.isArray(r.queues)) fail(label);
    if (r.queues.some((q) => typeof q !== 'string')) fail(label);
    return {
      id: r.id,
      name: typeof r.name === 'string' ? r.name : '',
      queues: r.queues as string[],
      lastSeen: isNum(r.lastSeen) ? r.lastSeen : 0,
      activeJobs: reqNum(r, 'activeJobs', label),
      processedJobs: reqNum(r, 'processedJobs', label),
      failedJobs: reqNum(r, 'failedJobs', label),
    };
  });
}

function parseCronEntries<T extends { name: string }>(value: unknown, label: string): T[] {
  if (!Array.isArray(value)) fail(label);
  return value.map((item) => {
    const r = reqRecord(item, label);
    if (typeof r.name !== 'string' || !r.name) fail(label);
    return r as unknown as T;
  });
}

function parseThroughput(value: unknown, label: string): OverviewResponse['throughput'] {
  const r = reqRecord(value, label);
  return {
    pushPerSec: reqNum(r, 'pushPerSec', label),
    pullPerSec: reqNum(r, 'pullPerSec', label),
    completePerSec: reqNum(r, 'completePerSec', label),
    failPerSec: reqNum(r, 'failPerSec', label),
  };
}

function parseMemory(value: unknown, label: string): OverviewResponse['memory'] {
  const r = reqRecord(value, label);
  return {
    heapUsed: reqNum(r, 'heapUsed', label),
    heapTotal: reqNum(r, 'heapTotal', label),
    rss: reqNum(r, 'rss', label),
  };
}

const parseStorage = (v: unknown, label: string): StorageStatus =>
  v === undefined ? {} : (reqRecord(v, label) as StorageStatus);

function parseJobTotals(s: Record<string, unknown>, label: string) {
  return {
    totalPushed: reqNum(s, 'totalPushed', label),
    totalPulled: reqNum(s, 'totalPulled', label),
    totalCompleted: reqNum(s, 'totalCompleted', label),
    totalFailed: reqNum(s, 'totalFailed', label),
  };
}

export type ClassicOverviewData = Omit<OverviewResponse, 'timestamp'>;

export function parseClassicOverview(value: unknown): ClassicOverviewData {
  const root = assertOk(value, 'overview');
  const s = reqRecord(root.stats, 'overview');
  const w = reqRecord(root.workers, 'overview');
  const c = reqRecord(root.crons, 'overview');
  if (typeof w.truncated !== 'boolean' || typeof c.truncated !== 'boolean') fail('overview');
  return {
    ok: true,
    stats: {
      waiting: reqNum(s, 'waiting', 'overview'),
      active: reqNum(s, 'active', 'overview'),
      delayed: reqNum(s, 'delayed', 'overview'),
      completed: reqNum(s, 'completed', 'overview'),
      dlq: reqNum(s, 'dlq', 'overview'),
      ...parseJobTotals(s, 'overview'),
      uptime: reqNum(s, 'uptime', 'overview'),
    },
    throughput: parseThroughput(root.throughput, 'overview'),
    latency: isRecord(root.latency)
      ? (root.latency as OverviewResponse['latency'])
      : { averages: {}, percentiles: {} },
    memory: parseMemory(root.memory, 'overview'),
    collections: isRecord(root.collections) ? (root.collections as Record<string, number>) : {},
    workers: {
      total: reqInt(w, 'total', 'overview'),
      active: reqInt(w, 'active', 'overview'),
      list: parseWorkersList(w.list, 'overview'),
      truncated: w.truncated,
    },
    crons: {
      total: reqInt(c, 'total', 'overview'),
      list: parseCronEntries<CronInfo>(c.list, 'overview'),
      truncated: c.truncated,
    },
    storage: parseStorage(root.storage, 'overview'),
  };
}

export interface ClassicMetricsData {
  stats: Pick<
    OverviewResponse['stats'],
    'totalPushed' | 'totalPulled' | 'totalCompleted' | 'totalFailed'
  >;
  throughput: OverviewResponse['throughput'];
  latency: OverviewResponse['latency'];
  memory: OverviewResponse['memory'];
  collections: Record<string, number>;
}

export function parseClassicMetrics(value: unknown): ClassicMetricsData {
  const root = assertOk(value, 'metrics');
  const s = reqRecord(root.stats, 'metrics');
  const lat = reqRecord(root.latency, 'metrics');
  const collections = reqRecord(root.collections, 'metrics');
  return {
    stats: parseJobTotals(s, 'metrics'),
    throughput: parseThroughput(root.throughput, 'metrics'),
    latency: {
      averages: isRecord(lat.averages) ? (lat.averages as Record<string, number>) : {},
      percentiles: isRecord(lat.percentiles)
        ? (lat.percentiles as OverviewResponse['latency']['percentiles'])
        : {},
    },
    memory: parseMemory(root.memory, 'metrics'),
    collections: collections as Record<string, number>,
  };
}

export interface ClassicUsageData {
  stats: Pick<
    OverviewResponse['stats'],
    'totalPushed' | 'totalPulled' | 'totalCompleted' | 'totalFailed' | 'uptime'
  >;
  memory: OverviewResponse['memory'];
  workers: { total: number; active: number };
  crons: { total: number };
  storage: StorageStatus;
}

export function parseClassicUsage(value: unknown): ClassicUsageData {
  const root = assertOk(value, 'usage');
  const s = reqRecord(root.stats, 'usage');
  const w = reqRecord(root.workers, 'usage');
  const c = reqRecord(root.crons, 'usage');
  return {
    stats: { ...parseJobTotals(s, 'usage'), uptime: reqNum(s, 'uptime', 'usage') },
    memory: parseMemory(root.memory, 'usage'),
    workers: { total: reqInt(w, 'total', 'usage'), active: reqInt(w, 'active', 'usage') },
    crons: { total: reqInt(c, 'total', 'usage') },
    storage: parseStorage(root.storage, 'usage'),
  };
}

export function parseClassicWorkers(value: unknown): Pick<OverviewResponse, 'workers'> {
  const w = reqRecord(assertOk(value, 'workers').workers, 'workers');
  if (typeof w.truncated !== 'boolean') fail('workers');
  return {
    workers: {
      total: reqInt(w, 'total', 'workers'),
      active: reqInt(w, 'active', 'workers'),
      list: parseWorkersList(w.list, 'workers'),
      truncated: w.truncated,
    },
  };
}

export function parseClassicOverviewTotals(value: unknown): {
  stats: Pick<OverviewResponse['stats'], 'waiting' | 'active' | 'delayed' | 'dlq'>;
} {
  const s = reqRecord(assertOk(value, 'queue totals').stats, 'queue totals');
  return {
    stats: {
      waiting: reqNum(s, 'waiting', 'queue totals'),
      active: reqNum(s, 'active', 'queue totals'),
      delayed: reqNum(s, 'delayed', 'queue totals'),
      dlq: reqNum(s, 'dlq', 'queue totals'),
    },
  };
}

export function parseClassicJobsOverview(value: unknown): {
  stats: Pick<
    OverviewResponse['stats'],
    'waiting' | 'active' | 'delayed' | 'totalCompleted' | 'totalFailed'
  >;
} {
  const s = reqRecord(assertOk(value, 'job totals').stats, 'job totals');
  if (s.delayed !== undefined && !isNum(s.delayed)) fail('job totals');
  return {
    stats: {
      waiting: reqNum(s, 'waiting', 'job totals'),
      active: reqNum(s, 'active', 'job totals'),
      delayed: (s.delayed as number | undefined) ?? 0,
      totalCompleted: reqNum(s, 'totalCompleted', 'job totals'),
      totalFailed: reqNum(s, 'totalFailed', 'job totals'),
    },
  };
}

export type ClassicQueuesPage = Omit<QueuesResponse, 'timestamp'>;

export function parseClassicQueuesPage(
  value: unknown,
  limit: number,
  offset: number
): ClassicQueuesPage {
  const root = assertOk(value, 'queues');
  if (!Array.isArray(root.queues)) fail('queues');
  const total = reqInt(root, 'total', 'queues');
  const queues: QueueSummary[] = root.queues.map((item) => {
    const r = reqRecord(item, 'queues');
    if (typeof r.name !== 'string' || !r.name || typeof r.paused !== 'boolean') fail('queues');
    return {
      name: r.name,
      waiting: reqInt(r, 'waiting', 'queues'),
      active: reqInt(r, 'active', 'queues'),
      delayed: reqInt(r, 'delayed', 'queues'),
      dlq: reqInt(r, 'dlq', 'queues'),
      paused: r.paused,
    };
  });
  return { ok: true, queues, total, limit, offset };
}

export function parseClassicDlqPage(value: unknown): { entries: DlqEntry[]; total: number } {
  const root = assertOk(value, 'DLQ');
  if (!Array.isArray(root.entries)) fail('DLQ');
  if (root.total !== undefined && !isInt(root.total)) fail('DLQ');
  const entries = root.entries.map((item) => {
    const r = reqRecord(item, 'DLQ');
    const job = reqRecord(r.job, 'DLQ');
    if (typeof job.id !== 'string' || !job.id) fail('DLQ');
    return r as unknown as DlqEntry;
  });
  return { entries, total: (root.total as number | undefined) ?? entries.length };
}

export interface ClassicCronRow {
  name: string;
  queue?: string;
  schedule?: string | null;
  repeatEvery?: number | null;
  nextRun?: number;
  /** End of the scheduling window; the broker reports `nextRun: 0` once it has passed. */
  endDate?: number | null;
  executions?: number;
  timezone?: string;
}

export const parseClassicCrons = (value: unknown): { crons: ClassicCronRow[] } => ({
  crons: parseCronEntries<ClassicCronRow>(assertOk(value, 'crons').crons, 'crons'),
});
