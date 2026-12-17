import { bq } from '@/lib/bq';
import {
  QUEUE_GROUP_STATUSES,
  type QueueGroupList,
  type QueueGroupMeta,
  type QueueGroupSnapshot,
  type QueueGroupStatus,
  type QueueLimitSnapshot,
  type QueueMetricsSnapshot,
  type QueueOperationsRepository,
} from '../application/QueueOperationsRepository';

export const bqQueueOperationsRepository: QueueOperationsRepository = {
  limits: async (queue, maxJobs, signal) =>
    parseLimits(await bq.queueOperations.limits(queue, maxJobs, signal)),
  group: async (queue, groupId, maxJobs, maxCount, start, end, signal) =>
    parseGroup(
      await bq.queueOperations.group(queue, groupId, maxJobs, maxCount, start, end, signal)
    ),
  groups: async (queue, status, start, end, signal) =>
    parseGroupList(await bq.queueOperations.groupList(queue, status, start, end, signal)),
  pauseGroup: async (queue, groupId) =>
    parseChanged(await bq.queueOperations.pauseGroup(queue, groupId)),
  resumeGroup: async (queue, groupId) =>
    parseChanged(await bq.queueOperations.resumeGroup(queue, groupId)),
  setGroupRateLimit: async (queue, groupId, max, duration) => {
    parseApplied(await bq.queueOperations.setGroupRateLimit(queue, groupId, max, duration));
  },
  removeGroupRateLimit: async (queue, groupId) =>
    parseRemoved(await bq.queueOperations.removeGroupRateLimit(queue, groupId)),
  setGroupConcurrency: async (queue, groupId, concurrency, ttlSeconds) => {
    parseApplied(
      await bq.queueOperations.setGroupConcurrency(queue, groupId, concurrency, ttlSeconds)
    );
  },
  removeGroupConcurrency: async (queue, groupId) =>
    parseRemoved(await bq.queueOperations.removeGroupConcurrency(queue, groupId)),
  deduplicationJobId: async (queue, id, signal) =>
    parseJobId(await bq.queueOperations.deduplicationJobId(queue, id, signal)),
  removeDeduplicationKey: async (queue, id) =>
    parseRemoved(await bq.queueOperations.removeDeduplicationKey(queue, id)),
  metrics: async (queue, type, start, end, signal) =>
    parseMetrics(await bq.queueOperations.metrics(queue, type, start, end, signal)),
  trimEvents: async (queue, maxLength) =>
    parseRemoved(await bq.queueOperations.trimEvents(queue, maxLength)),
};

function parseGroup(value: unknown): QueueGroupSnapshot {
  const group = record(okRecord(value, 'Queue group').group, 'Queue group');
  const rate = group.rateLimit;
  const entries = group.entries;
  const priorityCounts = group.priorityCounts;
  if (
    !integerAtLeast(group.jobs, 0) ||
    !integerAtLeast(group.active, 0) ||
    !integerAtLeast(group.totalGrouped, 0) ||
    typeof group.paused !== 'boolean' ||
    !Array.isArray(entries) ||
    entries.length > 100 ||
    !entries.every(validGroupJob) ||
    !isRecord(priorityCounts) ||
    !Object.entries(priorityCounts).every(
      ([priority, count]) =>
        /^\d+$/.test(priority) && Number(priority) <= 2_097_151 && integerAtLeast(count, 0)
    ) ||
    (rate !== null &&
      (!isRecord(rate) || !positiveInteger(rate.max) || !positiveInteger(rate.duration))) ||
    !integerAtLeast(group.rateLimitTtl, -2) ||
    (group.concurrency !== null && !positiveInteger(group.concurrency)) ||
    (group.status !== null && !isGroupStatus(group.status)) ||
    !validGroupMeta(group.meta)
  ) {
    throw malformed('Queue group');
  }
  return group as unknown as QueueGroupSnapshot;
}

export function parseGroupList(value: unknown): QueueGroupList {
  const list = record(okRecord(value, 'Queue group list').groups, 'Queue group list');
  const counts = record(list.counts, 'Queue group list');
  const groups = list.groups;
  if (
    !integerAtLeast(list.total, 0) ||
    !QUEUE_GROUP_STATUSES.every((status) => integerAtLeast(counts[status], 0)) ||
    !Array.isArray(groups) ||
    groups.length > 100 ||
    !groups.every(
      (entry) =>
        isRecord(entry) &&
        typeof entry.id === 'string' &&
        entry.id.length > 0 &&
        isGroupStatus(entry.status) &&
        (entry.count === undefined || integerAtLeast(entry.count, 0))
    )
  ) {
    throw malformed('Queue group list');
  }
  return {
    total: list.total as number,
    counts: Object.fromEntries(
      QUEUE_GROUP_STATUSES.map((status) => [status, counts[status] as number])
    ) as QueueGroupList['counts'],
    groups: groups as QueueGroupList['groups'],
  };
}

function isGroupStatus(value: unknown): value is QueueGroupStatus {
  return QUEUE_GROUP_STATUSES.some((status) => status === value);
}

function validGroupMeta(value: unknown): value is QueueGroupMeta {
  if (!isRecord(value)) return false;
  const limit = value.limit;
  return (
    Object.keys(value).every((key) => key === 'concurrency' || key === 'limit') &&
    (value.concurrency === undefined || positiveInteger(value.concurrency)) &&
    (limit === undefined ||
      (isRecord(limit) && positiveInteger(limit.max) && positiveInteger(limit.duration)))
  );
}

function validGroupJob(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.name === 'string' &&
    value.name.length > 0 &&
    integerAtLeast(value.priority, 0) &&
    (value.priority as number) <= 2_097_151 &&
    // Bunqueue keeps fractional milliseconds after a delay change (70981.44), so
    // these are finite non-negative numbers rather than integers.
    finiteAtLeast(value.delay, 0) &&
    finiteAtLeast(value.timestamp, 0)
  );
}

function parseChanged(value: unknown): boolean {
  const changed = okRecord(value, 'Queue group mutation').changed;
  if (typeof changed !== 'boolean') throw malformed('Queue group mutation');
  return changed;
}

function parseApplied(value: unknown): void {
  if (okRecord(value, 'Queue mutation').applied !== true) throw malformed('Queue mutation');
}

function parseLimits(value: unknown): QueueLimitSnapshot {
  const root = okRecord(value, 'Queue limits');
  const limits = record(root.limits, 'Queue limits');
  const rate = limits.rateLimit;
  if (
    rate !== null &&
    (!isRecord(rate) || !positiveInteger(rate.max) || !positiveInteger(rate.duration))
  ) {
    throw malformed('Queue limits');
  }
  if (limits.concurrency !== null && !positiveInteger(limits.concurrency)) {
    throw malformed('Queue limits');
  }
  if (!integerAtLeast(limits.rateLimitTtl, -2) || typeof limits.maxed !== 'boolean') {
    throw malformed('Queue limits');
  }
  return {
    rateLimit: rate as QueueLimitSnapshot['rateLimit'],
    concurrency: limits.concurrency as number | null,
    rateLimitTtl: limits.rateLimitTtl as number,
    maxed: limits.maxed,
  };
}

function parseJobId(value: unknown): string | null {
  const id = okRecord(value, 'deduplication lookup').jobId;
  if (id !== null && (typeof id !== 'string' || !id)) throw malformed('deduplication lookup');
  return id as string | null;
}

function parseRemoved(value: unknown): number {
  const removed = okRecord(value, 'Queue mutation').removed;
  if (!integerAtLeast(removed, 0)) throw malformed('Queue mutation');
  return removed as number;
}

export function parseMetrics(value: unknown): QueueMetricsSnapshot {
  const metrics = record(okRecord(value, 'Queue metrics').metrics, 'Queue metrics');
  const meta = record(metrics.meta, 'Queue metrics');
  if (
    !integerAtLeast(meta.count, 0) ||
    !integerAtLeast(meta.prevTS, 0) ||
    !integerAtLeast(meta.prevCount, 0) ||
    !integerAtLeast(metrics.count, 0) ||
    !Array.isArray(metrics.data) ||
    metrics.data.length > 100_001 ||
    !metrics.data.every((entry) => integerAtLeast(entry, 0))
  ) {
    throw malformed('Queue metrics');
  }
  return metrics as unknown as QueueMetricsSnapshot;
}

function okRecord(value: unknown, label: string): Record<string, unknown> {
  const result = record(value, label);
  if (result.ok !== true) throw malformed(label);
  return result;
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw malformed(label);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const positiveInteger = (value: unknown) => integerAtLeast(value, 1);
const integerAtLeast = (value: unknown, minimum: number) =>
  Number.isSafeInteger(value) && (value as number) >= minimum;
const finiteAtLeast = (value: unknown, minimum: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= minimum;
const malformed = (label: string) => new Error(`Malformed ${label} response`);
