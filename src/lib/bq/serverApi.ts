import { getBaseUrl } from '@/components/dashboard/stores/connectionStore';
import type { JobFull, QueueSummaryFull, StorageStatusFlat } from '../bqTypes';
import { parseQueueSummaryPayload } from '../dashboardPayloads';
import type {
  MetricsResponse,
  OverviewResponse,
  QueueDetailResponse,
  QueuesResponse,
  ReadinessResponse,
  StatsResponse,
} from '../types';
import {
  decodedHttpPathSegment,
  opaqueHttpPathSegment,
  queueHttpPathSegment,
} from '../upstreamPaths';
import {
  assertBulkJobCount,
  encodedAddJobRequest,
  encodedBulkJobRequest,
  FLOW_METADATA_KEYS,
} from './jobPayload';
import { BULK_TIMEOUT_MS, body, srv } from './transport';
import type { AddJobBody, BulkJobBody, HeapMB, JobStreamSnapshot } from './types';

const MAX_JOB_DATA_BYTES = 10 * 1024 * 1024;

function boundedUtf8Bytes(text: string, stopAfter: number): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit <= 0x7f) bytes += 1;
    else if (unit <= 0x7ff) bytes += 2;
    else if (
      unit >= 0xd800 &&
      unit <= 0xdbff &&
      index + 1 < text.length &&
      text.charCodeAt(index + 1) >= 0xdc00 &&
      text.charCodeAt(index + 1) <= 0xdfff
    ) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
    if (bytes > stopAfter) return bytes;
  }
  return bytes;
}

function encodedUpdateJobDataRequest(data: unknown): string {
  let encoded: string | undefined;
  try {
    encoded = JSON.stringify(data);
  } catch {
    throw new TypeError('Job data must be JSON serializable');
  }
  if (encoded === undefined) throw new TypeError('Job data must be JSON serializable');
  if (
    encoded.length > MAX_JOB_DATA_BYTES ||
    boundedUtf8Bytes(encoded, MAX_JOB_DATA_BYTES) > MAX_JOB_DATA_BYTES
  ) {
    throw new TypeError('Job data exceeds the 10 MiB UTF-8 limit');
  }
  if (encoded.startsWith('{')) {
    const parsed = JSON.parse(encoded) as Record<string, unknown>;
    const reserved = FLOW_METADATA_KEYS.filter((key) => Object.hasOwn(parsed, key));
    if (reserved.length > 0) {
      throw new TypeError(
        `Job data must not contain broker-owned flow metadata: ${reserved.join(', ')}.`
      );
    }
  }
  return `{"data":${encoded}}`;
}

const withSignal = (signal?: AbortSignal): RequestInit | undefined =>
  signal ? { signal } : undefined;

export const serverInfoApi = {
  overview: (init?: RequestInit) => srv<OverviewResponse>('/dashboard', init),
  queues: (limit = 500, offset = 0, signal?: AbortSignal) =>
    srv<QueuesResponse>(`/dashboard/queues?limit=${limit}&offset=${offset}`, withSignal(signal)),
  queuesSummary: async (signal?: AbortSignal) =>
    parseQueueSummaryPayload(
      await srv<unknown>('/queues/summary', withSignal(signal))
    ) as QueueSummaryFull[],
  queueDetail: (queue: string, includeJobs = true, signal?: AbortSignal) =>
    srv<QueueDetailResponse>(
      `/dashboard/queues/${queueHttpPathSegment(queue)}?includeJobs=${includeJobs}`,
      withSignal(signal)
    ),
  stats: (init?: RequestInit) => srv<StatsResponse>('/stats', init),
  storage: (signal?: AbortSignal) =>
    srv<{ ok: boolean; data: StorageStatusFlat }>('/storage', withSignal(signal), false),
  health: (signal?: AbortSignal) =>
    srv<{ ok?: boolean; version?: string } & Record<string, unknown>>(
      '/health',
      withSignal(signal),
      false,
      [503]
    ),
  healthz: (signal?: AbortSignal) =>
    srv<string>('/healthz', withSignal(signal), true, [], undefined, 'text'),
  live: (signal?: AbortSignal) =>
    srv<string>('/live', withSignal(signal), true, [], undefined, 'text'),
  ready: (signal?: AbortSignal) =>
    srv<ReadinessResponse>('/ready', withSignal(signal), false, [503]),
  metricsJson: (signal?: AbortSignal) => srv<MetricsResponse>('/metrics', withSignal(signal)),
  ping: (signal?: AbortSignal) =>
    srv<{ ok: boolean; data: { pong: boolean; time: number } }>('/ping', withSignal(signal)),
  prometheusUrl: () => `${getBaseUrl()}/prometheus`,
  gc: () => srv<{ ok: boolean; before: HeapMB; after: HeapMB }>('/gc', body('POST')),
  heapStats: (signal?: AbortSignal) =>
    srv<{
      ok: boolean;
      memory: HeapMB;
      heap: { objectCount: number; protectedCount: number; globalCount: number };
      collections: Record<string, unknown>;
      topObjectTypes: { type: string; count: number }[];
    }>('/heapstats', withSignal(signal)),
};

export const jobsApi = {
  jobsList: (
    queue: string,
    states?: string[],
    limit = 50,
    offset = 0,
    signal?: AbortSignal,
    asc?: boolean
  ) => {
    const search = new URLSearchParams();
    if (states?.length) search.set('states', states.join(','));
    search.set('limit', String(limit));
    search.set('offset', String(offset));
    if (asc !== undefined) search.set('asc', String(asc));
    return srv<{ ok: boolean; jobs: JobFull[] }>(
      `/queues/${queueHttpPathSegment(queue)}/jobs/list?${search}`,
      withSignal(signal)
    );
  },
  job: (id: string, signal?: AbortSignal) =>
    srv<{ ok: boolean; job: JobFull }>(`/jobs/${opaqueHttpPathSegment(id)}`, withSignal(signal)),
  jobByCustomId: (customId: string, signal?: AbortSignal) =>
    srv<{ ok: boolean; job: JobFull }>(
      `/jobs/custom/${decodedHttpPathSegment(customId, 'Custom job ID')}`,
      withSignal(signal)
    ),
  jobResult: (id: string, signal?: AbortSignal) =>
    srv<{ ok: boolean; result: unknown }>(
      `/jobs/${opaqueHttpPathSegment(id)}/result`,
      withSignal(signal)
    ),
  jobLogs: (id: string, signal?: AbortSignal) =>
    srv<{ ok: boolean; data: { logs: unknown[]; count: number } }>(
      `/jobs/${opaqueHttpPathSegment(id)}/logs`,
      withSignal(signal)
    ),
  jobChildren: (id: string, signal?: AbortSignal) =>
    srv<{ ok: boolean; data: { values: unknown } }>(
      `/jobs/${opaqueHttpPathSegment(id)}/children`,
      withSignal(signal)
    ),
  jobStreamSnapshot: (
    id: string,
    options: { afterSeq?: number; limit?: number } = {},
    signal?: AbortSignal
  ) => {
    const search = new URLSearchParams({ mode: 'json' });
    if (options.afterSeq !== undefined) search.set('afterSeq', String(options.afterSeq));
    if (options.limit !== undefined) search.set('limit', String(options.limit));
    return srv<{ ok: boolean; data: JobStreamSnapshot }>(
      `/jobs/${encodeURIComponent(opaqueHttpPathSegment(id))}/stream?${search}`,
      withSignal(signal)
    );
  },
  jobStreamUrl: (id: string, afterSeq?: number) => {
    const suffix =
      afterSeq !== undefined && afterSeq > 0
        ? `?afterSeq=${encodeURIComponent(String(afterSeq))}`
        : '';
    return `${getBaseUrl()}/jobs/${encodeURIComponent(opaqueHttpPathSegment(id))}/stream${suffix}`;
  },
  addJob: async (queue: string, job: AddJobBody) =>
    srv<{ ok: boolean; id: string }>(`/queues/${queueHttpPathSegment(queue)}/jobs`, {
      method: 'POST',
      body: encodedAddJobRequest(job),
    }),
  addJobsBulk: async (queue: string, jobs: BulkJobBody[]) => {
    assertBulkJobCount(jobs);
    return srv<{ ok: boolean; ids: string[] }>(
      `/queues/${queueHttpPathSegment(queue)}/jobs/bulk`,
      { method: 'POST', body: encodedBulkJobRequest(jobs) },
      true,
      [],
      BULK_TIMEOUT_MS
    );
  },
  pullBatch: (queue: string, count: number, owner?: string) =>
    srv<{ ok: boolean; jobs: { id: string }[]; tokens?: string[] }>(
      `/queues/${queueHttpPathSegment(queue)}/jobs/pull-batch`,
      body('POST', { count, ...(owner ? { owner } : {}) })
    ),
  ackBatch: (ids: string[], tokens?: string[]) =>
    srv<{ ok: boolean }>('/jobs/ack-batch', body('POST', { ids, ...(tokens ? { tokens } : {}) })),
  cancelJob: (id: string) => srv(`/jobs/${opaqueHttpPathSegment(id)}`, { method: 'DELETE' }),
  promoteJob: (id: string) => srv(`/jobs/${opaqueHttpPathSegment(id)}/promote`, body('POST')),
  discardJob: (id: string) => srv(`/jobs/${opaqueHttpPathSegment(id)}/discard`, body('POST')),
  retryJob: (id: string) => srv(`/jobs/${opaqueHttpPathSegment(id)}/move-to-wait`, body('POST')),
  failJob: (
    id: string,
    error?: string,
    options: { unrecoverable?: boolean; stack?: string[] } = {}
  ) => srv(`/jobs/${opaqueHttpPathSegment(id)}/fail`, body('POST', { error, ...options })),
  updateJobData: async (id: string, data: unknown) =>
    srv(`/jobs/${opaqueHttpPathSegment(id)}/data`, {
      method: 'PUT',
      body: encodedUpdateJobDataRequest(data),
    }),
  changePriority: (id: string, priority: number, lifo?: boolean) =>
    srv(
      `/jobs/${opaqueHttpPathSegment(id)}/priority`,
      body('PUT', { priority, ...(lifo === undefined ? {} : { lifo }) })
    ),
  changeDelay: (id: string, delay: number) =>
    srv(`/jobs/${opaqueHttpPathSegment(id)}/delay`, body('PUT', { delay })),
  moveToDelayed: (id: string, delay: number) =>
    srv(`/jobs/${opaqueHttpPathSegment(id)}/move-to-delayed`, body('POST', { delay })),
  addJobLog: (id: string, message: string, level?: 'info' | 'warn' | 'error') =>
    srv(`/jobs/${opaqueHttpPathSegment(id)}/logs`, body('POST', { message, level })),
  clearJobLogs: (id: string) =>
    srv(`/jobs/${opaqueHttpPathSegment(id)}/logs`, { method: 'DELETE' }),
  setJobProgress: (id: string, progress: number, message?: string) =>
    srv(`/jobs/${opaqueHttpPathSegment(id)}/progress`, body('POST', { progress, message })),
  waitForJob: (id: string, timeoutMs = 15_000, signal?: AbortSignal) => {
    const bounded = Math.max(0, Math.min(600_000, Math.round(timeoutMs)));
    return srv<{ ok: boolean; completed: boolean; result?: unknown; error?: string }>(
      `/jobs/${opaqueHttpPathSegment(id)}/wait`,
      { ...body('POST', { timeout: bounded }), ...(signal ? { signal } : {}) },
      false,
      [],
      Math.max(bounded + 5_000, 20_000)
    );
  },
};
