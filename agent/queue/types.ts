import type { QueueMetricType, QueueMetrics } from 'bunqueue/client';
import type { ServerConfig } from '../manager';

export interface QueueLimitSnapshot {
  rateLimit: { max: number; duration: number } | null;
  concurrency: number | null;
  rateLimitTtl: number;
  maxed: boolean;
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

export interface QueueOperationsPort {
  limits(config: ServerConfig, queue: string, maxJobs?: number): Promise<QueueLimitSnapshot>;
  group(
    config: ServerConfig,
    queue: string,
    groupId: string,
    maxJobs?: number,
    maxCount?: number,
    start?: number,
    end?: number
  ): Promise<QueueGroupSnapshot>;
  groups(
    config: ServerConfig,
    queue: string,
    status: QueueGroupStatus | undefined,
    start: number,
    end: number
  ): Promise<QueueGroupList>;
  pauseGroup(config: ServerConfig, queue: string, groupId: string): Promise<boolean>;
  resumeGroup(config: ServerConfig, queue: string, groupId: string): Promise<boolean>;
  setGroupRateLimit(
    config: ServerConfig,
    queue: string,
    groupId: string,
    max: number,
    duration: number
  ): Promise<void>;
  removeGroupRateLimit(config: ServerConfig, queue: string, groupId: string): Promise<number>;
  setGroupConcurrency(
    config: ServerConfig,
    queue: string,
    groupId: string,
    concurrency: number,
    ttlSeconds?: number
  ): Promise<void>;
  removeGroupConcurrency(config: ServerConfig, queue: string, groupId: string): Promise<number>;
  deduplicationJobId(
    config: ServerConfig,
    queue: string,
    deduplicationId: string
  ): Promise<string | null>;
  removeDeduplicationKey(
    config: ServerConfig,
    queue: string,
    deduplicationId: string
  ): Promise<number>;
  removeDlqJob(config: ServerConfig, queue: string, jobId: string): Promise<boolean>;
  metrics(
    config: ServerConfig,
    queue: string,
    type: QueueMetricType,
    start: number,
    end: number
  ): Promise<QueueMetrics>;
  trimEvents(config: ServerConfig, queue: string, maxLength: number): Promise<number>;
  close(): Promise<void>;
}

export class QueueOperationsUnavailableError extends Error {}
