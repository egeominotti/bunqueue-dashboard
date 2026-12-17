import { Queue, type QueueMetricType, type QueueMetrics } from 'bunqueue/client';
import { managedConnection } from '../managedConnection';
import type { ServerConfig } from '../manager';
import type {
  QueueGroupList,
  QueueGroupSnapshot,
  QueueGroupStatus,
  QueueLimitSnapshot,
  QueueOperationsPort,
} from './types';
import { QueueOperationsUnavailableError } from './types';

export type QueueOperationsClient = Pick<
  Queue,
  | 'waitUntilReady'
  | 'getGlobalRateLimit'
  | 'getGlobalConcurrency'
  | 'getRateLimitTtl'
  | 'isMaxed'
  | 'getGroupJobsCount'
  | 'getGroupsJobsCount'
  | 'getGroupActiveCount'
  | 'setGroupRateLimit'
  | 'getGroupRateLimit'
  | 'removeGroupRateLimit'
  | 'getGroupRateLimitTtl'
  | 'setGroupConcurrency'
  | 'getGroupConcurrency'
  | 'removeGroupConcurrency'
  | 'pauseGroup'
  | 'resumeGroup'
  | 'isGroupPaused'
  | 'getGroups'
  | 'getGroupsByStatus'
  | 'getGroupsCount'
  | 'getGroupsCountByStatus'
  | 'getGroupStatus'
  | 'getGroupMeta'
  | 'getGroupJobs'
  | 'getCountsPerPriorityForGroup'
  | 'getDeduplicationJobId'
  | 'removeDeduplicationKey'
  | 'removeDlqJob'
  | 'getMetrics'
  | 'trimEvents'
  | 'close'
>;
export type QueueOperationsClientFactory = (
  config: ServerConfig,
  queue: string
) => QueueOperationsClient;

/** Serializes operator reads and mutations and owns each dedicated TCP session. */
export class QueueOperationsRuntime implements QueueOperationsPort {
  private gate: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(private readonly createClient: QueueOperationsClientFactory = defaultClient) {}

  limits(config: ServerConfig, queue: string, maxJobs?: number): Promise<QueueLimitSnapshot> {
    return this.withQueue(config, queue, async (client) => {
      const [rateLimit, concurrency, rateLimitTtl, maxed] = await Promise.all([
        client.getGlobalRateLimit(),
        client.getGlobalConcurrency(),
        client.getRateLimitTtl(maxJobs),
        client.isMaxed(),
      ]);
      return { rateLimit, concurrency, rateLimitTtl, maxed };
    });
  }

  group(
    config: ServerConfig,
    queue: string,
    groupId: string,
    maxJobs?: number,
    maxCount?: number,
    start?: number,
    end?: number
  ): Promise<QueueGroupSnapshot> {
    return this.withQueue(config, queue, async (client) => {
      const [
        jobs,
        active,
        totalGrouped,
        rateLimit,
        rateLimitTtl,
        concurrency,
        paused,
        groupJobs,
        priorityCounts,
        status,
        meta,
      ] = await Promise.all([
        client.getGroupJobsCount(groupId),
        client.getGroupActiveCount(groupId),
        client.getGroupsJobsCount(maxCount),
        client.getGroupRateLimit(groupId),
        client.getGroupRateLimitTtl(groupId, maxJobs),
        client.getGroupConcurrency(groupId),
        client.isGroupPaused(groupId),
        client.getGroupJobs(groupId, start, end),
        client.getCountsPerPriorityForGroup(groupId),
        client.getGroupStatus(groupId),
        client.getGroupMeta(groupId),
      ]);
      return {
        status,
        meta: {
          ...(meta.concurrency !== undefined && { concurrency: meta.concurrency }),
          ...(meta.limit !== undefined && {
            limit: { max: meta.limit.max, duration: meta.limit.duration },
          }),
        },
        jobs,
        active,
        totalGrouped,
        rateLimit,
        rateLimitTtl,
        concurrency,
        paused,
        entries: groupJobs.map((job) => ({
          id: job.id,
          name: job.name,
          priority: job.priority,
          delay: job.delay,
          timestamp: job.timestamp,
        })),
        priorityCounts: Object.fromEntries(
          Object.entries(priorityCounts).map(([priority, count]) => [String(priority), count])
        ),
      };
    });
  }

  groups(
    config: ServerConfig,
    queue: string,
    status: QueueGroupStatus | undefined,
    start: number,
    end: number
  ): Promise<QueueGroupList> {
    return this.withQueue(config, queue, async (client) => {
      const [total, counts, groups] = await Promise.all([
        client.getGroupsCount(),
        client.getGroupsCountByStatus(),
        status === undefined
          ? client.getGroups(start, end)
          : client
              .getGroupsByStatus(status, start, end)
              .then((entries) => entries.map(({ id, count }) => ({ id, status, count }))),
      ]);
      return {
        total,
        counts: {
          waiting: counts.waiting,
          limited: counts.limited,
          maxed: counts.maxed,
          paused: counts.paused,
        },
        groups: groups.map((group) => ({ ...group })),
      };
    });
  }

  pauseGroup(config: ServerConfig, queue: string, groupId: string): Promise<boolean> {
    return this.withQueue(config, queue, (client) => client.pauseGroup(groupId));
  }

  resumeGroup(config: ServerConfig, queue: string, groupId: string): Promise<boolean> {
    return this.withQueue(config, queue, (client) => client.resumeGroup(groupId));
  }

  setGroupRateLimit(
    config: ServerConfig,
    queue: string,
    groupId: string,
    max: number,
    duration: number
  ): Promise<void> {
    return this.withQueue(config, queue, (client) =>
      client.setGroupRateLimit(groupId, max, duration)
    );
  }

  removeGroupRateLimit(config: ServerConfig, queue: string, groupId: string): Promise<number> {
    return this.withQueue(config, queue, (client) => client.removeGroupRateLimit(groupId));
  }

  setGroupConcurrency(
    config: ServerConfig,
    queue: string,
    groupId: string,
    concurrency: number,
    ttlSeconds?: number
  ): Promise<void> {
    return this.withQueue(config, queue, (client) =>
      ttlSeconds === undefined
        ? client.setGroupConcurrency(groupId, concurrency)
        : client.setGroupConcurrency(groupId, concurrency, { ttlSeconds })
    );
  }

  removeGroupConcurrency(config: ServerConfig, queue: string, groupId: string): Promise<number> {
    return this.withQueue(config, queue, (client) => client.removeGroupConcurrency(groupId));
  }

  deduplicationJobId(
    config: ServerConfig,
    queue: string,
    deduplicationId: string
  ): Promise<string | null> {
    return this.withQueue(config, queue, (client) =>
      client.getDeduplicationJobId(deduplicationId)
    );
  }

  removeDeduplicationKey(
    config: ServerConfig,
    queue: string,
    deduplicationId: string
  ): Promise<number> {
    return this.withQueue(config, queue, (client) => client.removeDeduplicationKey(deduplicationId));
  }

  removeDlqJob(config: ServerConfig, queue: string, jobId: string): Promise<boolean> {
    return this.withQueue(config, queue, (client) => client.removeDlqJob(jobId));
  }

  metrics(
    config: ServerConfig,
    queue: string,
    type: QueueMetricType,
    start: number,
    end: number
  ): Promise<QueueMetrics> {
    return this.withQueue(config, queue, (client) => client.getMetrics(type, start, end));
  }

  trimEvents(config: ServerConfig, queue: string, maxLength: number): Promise<number> {
    return this.withQueue(config, queue, (client) => client.trimEvents(maxLength));
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.gate;
  }

  private withQueue<T>(
    config: ServerConfig,
    queue: string,
    operation: (client: QueueOperationsClient) => Promise<T>
  ): Promise<T> {
    return this.serial(async () => {
      const client = this.createClient(config, queue);
      try {
        await client.waitUntilReady();
        return await operation(client);
      } finally {
        client.close();
      }
    });
  }

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    if (this.closed) {
      return Promise.reject(new QueueOperationsUnavailableError('Queue operations runtime is closed'));
    }
    const runIfOpen = (): Promise<T> => {
      if (this.closed) {
        return Promise.reject(new QueueOperationsUnavailableError('Queue operations runtime is closed'));
      }
      return operation();
    };
    const result = this.gate.then(runIfOpen, runIfOpen);
    this.gate = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }
}

function connectionFor(config: ServerConfig) {
  return managedConnection(config);
}

function defaultClient(config: ServerConfig, queue: string): QueueOperationsClient {
  return new Queue(queue, {
    autoBatch: { enabled: false },
    connection: { ...connectionFor(config), poolSize: 1 },
  });
}
