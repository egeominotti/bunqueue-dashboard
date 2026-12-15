import { bq } from '@/lib/bq';
import type { JobFull } from '@/lib/bqTypes';
import { queueHttpPathError } from '@/lib/upstreamPaths';
import {
  assertQueueDetail,
  type StableQueueDetail,
  stripVolatileQueueDetail,
} from '../queue/queueDiscovery';

export const QUEUE_DETAIL_COUNT_KEYS = [
  'waiting',
  'prioritized',
  'active',
  'waiting-children',
  'delayed',
  'completed',
  'failed',
  'paused',
] as const;

export const QUEUE_DETAIL_RECENT_STATES = [
  'active',
  'waiting',
  'prioritized',
  'paused',
  'waiting-children',
  'completed',
  'failed',
  'delayed',
];

export const MAX_DEPTH_POINTS = 40;
export const DEPTH_SAMPLE_MS = 2000;

export type QueueDetailSnapshot =
  | {
      queue: string;
      exists: false;
      detail: null;
      jobs: JobFull[];
      recentJobsError: null;
    }
  | {
      queue: string;
      exists: true;
      detail: StableQueueDetail;
      jobs: JobFull[];
      recentJobsError: string | null;
    };

export async function fetchQueueDetailSnapshot(
  name: string,
  signal: AbortSignal
): Promise<QueueDetailSnapshot | null> {
  if (!name) return null;
  if (queueHttpPathError(name)) {
    return { queue: name, exists: false, detail: null, jobs: [], recentJobsError: null };
  }
  const [summary, detailResult, recentJobs] = await Promise.all([
    bq.queuesSummary(signal),
    bq
      .queueDetail(name, false, signal)
      .then((detail) => ({ ok: true as const, detail }))
      .catch((caught: unknown) => ({ ok: false as const, error: caught })),
    bq
      .jobsList(name, QUEUE_DETAIL_RECENT_STATES, 12, 0, signal, false)
      .then((result) => ({ jobs: result.jobs ?? [], error: null as string | null }))
      .catch((caught: unknown) => ({
        jobs: [] as JobFull[],
        error: (caught as Error).message || 'Unknown error',
      })),
  ]);
  if (!summary.some((queue) => queue.name === name)) {
    return { queue: name, exists: false, detail: null, jobs: [], recentJobsError: null };
  }
  if (!detailResult.ok) throw detailResult.error;
  assertQueueDetail(detailResult.detail, name);
  return {
    queue: name,
    exists: true,
    detail: stripVolatileQueueDetail(detailResult.detail),
    jobs: recentJobs.jobs,
    recentJobsError: recentJobs.error,
  };
}
