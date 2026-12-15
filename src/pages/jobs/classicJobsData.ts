import { bq } from '@/lib/bq';
import { call, serverHeadersFor } from '@/lib/bq/transport';
import { formatNumber } from '@/lib/format';
import { settledPool } from '@/lib/promisePool';
import type { Job, QueuesResponse } from '@/lib/types';

export const ALL_QUEUES = '__all__';
export const JOB_STATUS = ['all', 'waiting', 'active', 'completed', 'failed'] as const;
export type StatusFilter = (typeof JOB_STATUS)[number];
export const JOBS_PER_QUEUE = 40;
export const CLASSIC_JOBS_PAGE_SIZE = 25;
export const MAX_ALL_QUEUE_JOB_FANOUT = 100;

const JOB_FANOUT = 8;
const QUEUE_PAGE_SIZE = 500;
const MAX_QUEUE_PAGES = 20;
const MAX_DISCOVERED_QUEUES = QUEUE_PAGE_SIZE * MAX_QUEUE_PAGES;

export interface JobsLoad {
  scopeKey: string;
  jobs: Job[];
  failures: { queue: string; message: string }[];
  queueCount: number;
  blockedReason: string | null;
}

function validateQueuePage(
  page: QueuesResponse,
  requestedOffset: number,
  expectedTotal: number | null
): void {
  if (
    page == null ||
    typeof page !== 'object' ||
    page.ok !== true ||
    !Array.isArray(page.queues) ||
    !Number.isSafeInteger(page.total) ||
    page.total < 0 ||
    page.total > MAX_DISCOVERED_QUEUES ||
    (expectedTotal !== null && page.total !== expectedTotal) ||
    page.offset !== requestedOffset ||
    page.limit !== QUEUE_PAGE_SIZE ||
    page.queues.length !== Math.min(QUEUE_PAGE_SIZE, page.total - requestedOffset) ||
    page.queues.length > QUEUE_PAGE_SIZE ||
    page.queues.some(
      (row) =>
        row == null ||
        typeof row !== 'object' ||
        typeof row.name !== 'string' ||
        row.name.length === 0 ||
        row.name.length > 256 ||
        !/^[a-zA-Z0-9_\-.:]+$/.test(row.name)
    )
  ) {
    throw new Error('Queue discovery returned a malformed or unsafe page');
  }
}

export async function discoverAllQueues(signal?: AbortSignal): Promise<QueuesResponse> {
  // Pin one server URL + bearer target across all pages so a mid-discovery
  // connection switch cannot mix Server A and Server B pages.
  const target = bq.captureServerRequestTarget();
  const headers = { ...serverHeadersFor(target) };
  const fetchPage = (offset: number) =>
    call<QueuesResponse>(
      target.baseUrl,
      `/dashboard/queues?limit=${QUEUE_PAGE_SIZE}&offset=${offset}`,
      headers,
      signal ? { signal } : undefined
    );

  signal?.throwIfAborted();
  const first = await fetchPage(0);
  validateQueuePage(first, 0, null);
  const queues = [...first.queues];
  const names = new Set<string>();
  for (const row of queues) {
    if (names.has(row.name))
      throw new Error(`Queue discovery returned duplicate queue ${row.name}`);
    names.add(row.name);
  }
  const total = first.total;
  let pageCount = 1;
  while (queues.length < total) {
    signal?.throwIfAborted();
    if (pageCount >= MAX_QUEUE_PAGES || queues.length >= MAX_DISCOVERED_QUEUES)
      throw new Error(`Queue discovery exceeds the safety limit of ${MAX_DISCOVERED_QUEUES}`);
    const offset = queues.length;
    const page = await fetchPage(offset);
    validateQueuePage(page, offset, total);
    for (const row of page.queues) {
      if (names.has(row.name))
        throw new Error(`Queue discovery pages overlap at queue ${row.name}`);
      names.add(row.name);
      queues.push(row);
    }
    pageCount += 1;
  }
  const stableTimestamp =
    typeof first.timestamp === 'number' && Number.isFinite(first.timestamp) ? 0 : first.timestamp;
  return { ...first, queues, total, limit: queues.length, offset: 0, timestamp: stableTimestamp };
}

export async function fetchClassicJobs(
  params: {
    queue: string;
    status: StatusFilter;
    queueNames: string[];
    hasDiscovery: boolean;
    scopeKey: string;
  },
  signal: AbortSignal
): Promise<JobsLoad | null> {
  const { queue, status, queueNames, hasDiscovery, scopeKey } = params;
  if (queue === ALL_QUEUES && !hasDiscovery) return null;
  const names = queue === ALL_QUEUES ? queueNames : [queue];
  if (queue === ALL_QUEUES && names.length > MAX_ALL_QUEUE_JOB_FANOUT) {
    return {
      scopeKey,
      jobs: [],
      failures: [],
      queueCount: names.length,
      blockedReason: `All-queue job browsing is limited to ${MAX_ALL_QUEUE_JOB_FANOUT} queues; ${formatNumber(names.length)} were discovered. Select one queue to avoid an unsafe request fan-out.`,
    };
  }
  const states = status === 'all' ? undefined : [status];
  const client = bq.createServerTargetClient(bq.captureServerRequestTarget(), signal);
  const settled = await settledPool(
    names,
    JOB_FANOUT,
    async (name) => {
      signal.throwIfAborted();
      const response = await client.jobsList(name, states, JOBS_PER_QUEUE, 0, false);
      return response.jobs.map((job) => ({
        ...job,
        stacktrace: job.stacktrace ?? undefined,
        queue: job.queue ?? name,
      }));
    },
    signal
  );
  signal.throwIfAborted();
  const jobs: Job[] = [];
  const failures: JobsLoad['failures'] = [];
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') jobs.push(...result.value);
    else {
      failures.push({
        queue: names[index],
        message: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    }
  });
  return {
    scopeKey,
    jobs: jobs.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    failures,
    queueCount: names.length,
    blockedReason: null,
  };
}

export function resolveJobsEmptyMessage(
  activeLoad: JobsLoad | null,
  queue: string,
  hasQs: boolean,
  queuesError: Error | null,
  jobsError: Error | null,
  search: string
): string {
  if (activeLoad?.blockedReason) return activeLoad.blockedReason;
  if (queue === ALL_QUEUES && queuesError && !hasQs) {
    return `Queue discovery unavailable — ${queuesError.message}`;
  }
  if (jobsError && !activeLoad) return `Could not load jobs — ${jobsError.message}`;
  if (
    activeLoad &&
    activeLoad.queueCount > 0 &&
    activeLoad.failures.length === activeLoad.queueCount
  ) {
    return `Could not load jobs from any of the ${activeLoad.queueCount} queues.`;
  }
  if (search.trim() && activeLoad?.failures.length) {
    return 'No matching jobs in the queue results that could be loaded.';
  }
  if (search.trim()) return 'No jobs match this search.';
  return 'No jobs found.';
}

export function jobDataName(data: unknown): string | null {
  if (data == null || typeof data !== 'object' || Array.isArray(data)) return null;
  const name = (data as Record<string, unknown>).name;
  return typeof name === 'string' && name.length > 0 ? name : null;
}
