export interface QueueLimitSnapshot {
  rateLimit: { max: number; duration: number } | null;
  concurrency: number | null;
  rateLimitTtl: number;
  maxed: boolean;
}

export interface QueueMetricsSnapshot {
  meta: { count: number; prevTS: number; prevCount: number };
  data: number[];
  count: number;
}

export type QueueGroupStatus = 'waiting' | 'limited' | 'maxed' | 'paused';

export const QUEUE_GROUP_STATUSES: readonly QueueGroupStatus[] = [
  'waiting',
  'limited',
  'maxed',
  'paused',
];

export interface QueueGroupMeta {
  concurrency?: number;
  limit?: { max: number; duration: number };
}

export interface QueueGroupListEntry {
  id: string;
  status: QueueGroupStatus;
  /** Pending job count; present only when the list is filtered by status. */
  count?: number;
}

export interface QueueGroupList {
  total: number;
  counts: Record<QueueGroupStatus, number>;
  groups: QueueGroupListEntry[];
}

export interface QueueGroupSnapshot {
  /** Broker group status; null when the group has no pending jobs. */
  status: QueueGroupStatus | null;
  meta: QueueGroupMeta;
  jobs: number;
  active: number;
  totalGrouped: number;
  paused: boolean;
  entries: QueueGroupJobSummary[];
  priorityCounts: Record<string, number>;
  rateLimit: { max: number; duration: number } | null;
  rateLimitTtl: number;
  concurrency: number | null;
}

export interface QueueGroupJobSummary {
  id: string;
  name: string;
  priority: number;
  delay: number;
  timestamp: number;
}

export interface QueueOperationsRepository {
  limits(queue: string, maxJobs?: number, signal?: AbortSignal): Promise<QueueLimitSnapshot>;
  group(
    queue: string,
    groupId: string,
    maxJobs?: number,
    maxCount?: number,
    start?: number,
    end?: number,
    signal?: AbortSignal
  ): Promise<QueueGroupSnapshot>;
  groups(
    queue: string,
    status: QueueGroupStatus | undefined,
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<QueueGroupList>;
  pauseGroup(queue: string, groupId: string): Promise<boolean>;
  resumeGroup(queue: string, groupId: string): Promise<boolean>;
  setGroupRateLimit(queue: string, groupId: string, max: number, duration: number): Promise<void>;
  removeGroupRateLimit(queue: string, groupId: string): Promise<number>;
  setGroupConcurrency(
    queue: string,
    groupId: string,
    concurrency: number,
    ttlSeconds?: number
  ): Promise<void>;
  removeGroupConcurrency(queue: string, groupId: string): Promise<number>;
  deduplicationJobId(
    queue: string,
    deduplicationId: string,
    signal?: AbortSignal
  ): Promise<string | null>;
  removeDeduplicationKey(queue: string, deduplicationId: string): Promise<number>;
  metrics(
    queue: string,
    type: 'completed' | 'failed',
    start: number,
    end: number,
    signal?: AbortSignal
  ): Promise<QueueMetricsSnapshot>;
  trimEvents(queue: string, maxLength: number): Promise<number>;
}
