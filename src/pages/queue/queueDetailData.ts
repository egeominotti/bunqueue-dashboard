import { api } from '@/lib/api';
import { bq } from '@/lib/bq';
import type { Job, QueueCounts, QueueDetailResponse } from '@/lib/types';

export const RECENT_STATES = [
  'active',
  'waiting',
  'prioritized',
  'waiting-children',
  'completed',
  'failed',
  'delayed',
  'paused',
];

export type StableQueueDetail = Omit<QueueDetailResponse, 'timestamp'>;

export const EMPTY_QUEUE_DETAIL: {
  detail: StableQueueDetail;
  jobs: Job[];
  recentJobsError: string | null;
} = {
  detail: {
    ok: false,
    name: '',
    counts: {
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0,
      prioritized: 0,
      'waiting-children': 0,
      paused: 0,
    },
    paused: false,
    priorityCounts: {},
    dlqPreview: [],
  },
  jobs: [],
  recentJobsError: null,
};

const isNonNegInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Validate queue detail shape & counts and strip volatile timestamp. */
export function parseClassicQueueDetail(value: unknown, expectedName: string): StableQueueDetail {
  if (!isRecord(value) || value.ok !== true || value.name !== expectedName) {
    throw new Error(`Malformed queue detail response for "${expectedName}"`);
  }
  const c = value.counts;
  if (
    !isRecord(c) ||
    !isNonNegInt(c.waiting) ||
    !isNonNegInt(c.active) ||
    !isNonNegInt(c.completed) ||
    !isNonNegInt(c.failed) ||
    !isNonNegInt(c.delayed) ||
    (c.paused !== undefined && !isNonNegInt(c.paused)) ||
    (c.prioritized !== undefined && !isNonNegInt(c.prioritized)) ||
    (c['waiting-children'] !== undefined && !isNonNegInt(c['waiting-children'])) ||
    typeof value.paused !== 'boolean'
  ) {
    throw new Error(`Malformed queue detail counts for "${expectedName}"`);
  }
  const counts: QueueCounts = {
    waiting: c.waiting,
    active: c.active,
    completed: c.completed,
    failed: c.failed,
    delayed: c.delayed,
    paused: (c.paused as number | undefined) ?? 0,
    prioritized: (c.prioritized as number | undefined) ?? 0,
    'waiting-children': (c['waiting-children'] as number | undefined) ?? 0,
  };
  return {
    ok: true,
    name: value.name,
    counts,
    paused: value.paused,
    priorityCounts: isRecord(value.priorityCounts)
      ? (value.priorityCounts as Record<string, number>)
      : {},
    dlqPreview: Array.isArray(value.dlqPreview)
      ? (value.dlqPreview as QueueDetailResponse['dlqPreview'])
      : [],
  };
}

/** Validate recent jobs list envelope before rendering. */
export function parseClassicRecentJobs(value: unknown): Job[] {
  if (!isRecord(value) || value.ok !== true || !Array.isArray(value.jobs)) {
    throw new Error('Malformed recent jobs response.');
  }
  return value.jobs.map((candidate) => {
    if (!isRecord(candidate) || typeof candidate.id !== 'string' || !candidate.id) {
      throw new Error('Malformed recent jobs response.');
    }
    return candidate as unknown as Job;
  });
}

export async function loadClassicQueueDetail(name: string, signal: AbortSignal) {
  const summary = await bq.queuesSummary(signal);
  if (!summary.some((queue) => queue.name === name)) {
    return {
      exists: false as const,
      detail: null,
      jobs: [] as Job[],
      recentJobsError: null as string | null,
    };
  }
  const [rawDetail, recentJobs] = await Promise.all([
    api.queueDetail(name, false, signal),
    api
      .jobsList(name, { states: RECENT_STATES, limit: 12, asc: false }, signal)
      .then((result) => ({ jobs: parseClassicRecentJobs(result), error: null as string | null }))
      .catch((recentError: unknown) => ({
        jobs: [] as Job[],
        error: (recentError as Error).message || 'Unknown error',
      })),
  ]);
  const detail = parseClassicQueueDetail(rawDetail, name);
  return {
    exists: true as const,
    detail,
    jobs: recentJobs.jobs,
    recentJobsError: recentJobs.error,
  };
}
