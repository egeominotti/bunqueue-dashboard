import type { QueueMetricType } from 'bunqueue/client';
import type { ServerConfig } from '../manager';
import { assertManagedTarget, type ManagedTargetPolicy } from '../managedTarget';
import type {
  ManagedRuntimeAdmission,
  ManagedRuntimeSnapshot,
} from '../server/managedRuntime';
import type { RouteResponse } from '../server/types';
import type { QueueOperationsPort } from './types';
import { QueueOperationsUnavailableError } from './types';
import {
  eventRetention,
  exactJsonBody,
  exactQuery,
  groupJobsRange,
  groupListRange,
  metricsRange,
  optionalMaxCount,
  optionalGroupStatus,
  optionalMaxJobs,
  optionalTtlSeconds,
  positiveSafeInteger,
  requiredDeduplicationId,
  requiredGroupId,
  validateQueueName,
} from './validation';

const READ_ROUTE =
  /^\/queue-operations\/([^/]+)\/(limits|groups|group-list|deduplication|metrics)$/;
const MUTATION_ROUTE =
  /^\/queue-operations\/([^/]+)\/(groups\/(?:(?:rate-limit|concurrency)(?:\/remove)?|pause|resume)|deduplication\/remove|events\/trim)$/;

export async function routeQueueOperationsRequest(
  request: Request,
  pathname: string,
  method: string,
  config: ServerConfig,
  runtime: QueueOperationsPort,
  running: boolean,
  admission?: ManagedRuntimeAdmission,
  targetPolicy?: ManagedTargetPolicy
): Promise<RouteResponse | null> {
  const read = pathname.match(READ_ROUTE);
  if (read && method === 'GET') {
    const queue = decodedQueue(read[1]);
    if (read[2] === 'limits') {
      const query = pinnedQuery(request, config, ['target', 'maxJobs'], targetPolicy);
      assertRunning(running);
      const maxJobs = optionalMaxJobs(query);
      return admitted(query, config, running, admission, targetPolicy, async ({ config: current }) =>
        ok({ limits: await runtime.limits(current, queue, maxJobs) })
      );
    }
    if (read[2] === 'deduplication') {
      const query = pinnedQuery(request, config, ['target', 'deduplicationId'], targetPolicy);
      const id = requiredDeduplicationId(query.get('deduplicationId'));
      assertRunning(running);
      return admitted(query, config, running, admission, targetPolicy, async ({ config: current }) =>
        ok({ jobId: await runtime.deduplicationJobId(current, queue, id) })
      );
    }
    if (read[2] === 'group-list') {
      const query = pinnedQuery(request, config, ['target', 'status', 'start', 'end'], targetPolicy);
      const status = optionalGroupStatus(query.get('status'));
      const range = groupListRange(query);
      assertRunning(running);
      return admitted(query, config, running, admission, targetPolicy, async ({ config: current }) =>
        ok({ groups: await runtime.groups(current, queue, status, range.start, range.end) })
      );
    }
    if (read[2] === 'groups') {
      const query = pinnedQuery(
        request,
        config,
        ['target', 'groupId', 'maxJobs', 'maxCount', 'start', 'end'],
        targetPolicy
      );
      const groupId = requiredGroupId(query.get('groupId'));
      const maxJobs = optionalMaxJobs(query);
      const maxCount = optionalMaxCount(query);
      const range = groupJobsRange(query);
      assertRunning(running);
      return admitted(query, config, running, admission, targetPolicy, async ({ config: current }) =>
        ok({
          group: await runtime.group(
            current,
            queue,
            groupId,
            maxJobs,
            maxCount,
            range.start,
            range.end
          ),
        })
      );
    }
    const query = pinnedQuery(request, config, ['target', 'type', 'start', 'end'], targetPolicy);
    const type = metricType(query.get('type'));
    const range = metricsRange(query);
    assertRunning(running);
    return admitted(query, config, running, admission, targetPolicy, async ({ config: current }) =>
      ok({ metrics: await runtime.metrics(current, queue, type, range.start, range.end) })
    );
  }

  const mutation = pathname.match(MUTATION_ROUTE);
  if (mutation && method === 'POST') {
    const queue = decodedQueue(mutation[1]);
    const query = pinnedQuery(request, config, ['target'], targetPolicy);
    assertRunning(running);
    if (mutation[2] === 'deduplication/remove') {
      const body = await exactJsonBody(request, ['deduplicationId']);
      const id = requiredDeduplicationId(
        typeof body.deduplicationId === 'string' ? body.deduplicationId : null
      );
      return admitted(query, config, running, admission, targetPolicy, async ({ config: current }) =>
        ok({ removed: await runtime.removeDeduplicationKey(current, queue, id) })
      );
    }
    if (mutation[2].startsWith('groups/')) {
      if (mutation[2] === 'groups/pause' || mutation[2] === 'groups/resume') {
        const body = await exactJsonBody(request, ['groupId']);
        const groupId = requiredGroupId(body.groupId);
        return admitted(
          query,
          config,
          running,
          admission,
          targetPolicy,
          async ({ config: current }) =>
            ok({
              changed:
                mutation[2] === 'groups/pause'
                  ? await runtime.pauseGroup(current, queue, groupId)
                  : await runtime.resumeGroup(current, queue, groupId),
            })
        );
      }
      const remove = mutation[2].endsWith('/remove');
      const rateLimit = mutation[2].includes('/rate-limit');
      const allowed = remove
        ? ['groupId']
        : rateLimit
          ? ['groupId', 'max', 'duration']
          : ['groupId', 'concurrency', 'ttlSeconds'];
      const body = await exactJsonBody(request, allowed);
      const groupId = requiredGroupId(body.groupId);
      return admitted(query, config, running, admission, targetPolicy, async ({ config: current }) => {
        if (remove) {
          const removed = rateLimit
            ? await runtime.removeGroupRateLimit(current, queue, groupId)
            : await runtime.removeGroupConcurrency(current, queue, groupId);
          return ok({ removed });
        }
        if (rateLimit) {
          await runtime.setGroupRateLimit(
            current,
            queue,
            groupId,
            positiveSafeInteger(body.max, 'max'),
            positiveSafeInteger(body.duration, 'duration')
          );
        } else {
          await runtime.setGroupConcurrency(
            current,
            queue,
            groupId,
            positiveSafeInteger(body.concurrency, 'concurrency'),
            optionalTtlSeconds(body.ttlSeconds)
          );
        }
        return ok({ applied: true });
      });
    }
    const body = await exactJsonBody(request, ['maxLength']);
    const retention = eventRetention(body.maxLength);
    return admitted(query, config, running, admission, targetPolicy, async ({ config: current }) =>
      ok({ removed: await runtime.trimEvents(current, queue, retention) })
    );
  }
  if (pathname.startsWith('/queue-operations/')) {
    return { status: 404, body: { ok: false, error: 'Unknown Queue operation' } };
  }
  return null;
}

function admitted<T>(
  query: URLSearchParams,
  config: ServerConfig,
  running: boolean,
  admission: ManagedRuntimeAdmission | undefined,
  targetPolicy: ManagedTargetPolicy | undefined,
  operation: (snapshot: ManagedRuntimeSnapshot) => Promise<T>
): Promise<T> {
  const execute = async (snapshot: ManagedRuntimeSnapshot) => {
    assertManagedTarget(query, snapshot.config, targetPolicy);
    assertRunning(snapshot.running);
    return operation(snapshot);
  };
  return admission ? admission(execute) : execute({ config, running });
}

function pinnedQuery(
  request: Request,
  config: ServerConfig,
  allowed: string[],
  targetPolicy?: ManagedTargetPolicy
) {
  const query = exactQuery(request.url, allowed);
  assertManagedTarget(query, config, targetPolicy);
  return query;
}

function decodedQueue(value: string): string {
  try {
    return validateQueueName(decodeURIComponent(value));
  } catch (error) {
    if (error instanceof URIError) throw new Error('Invalid URL-encoded queue name');
    throw error;
  }
}

function metricType(value: string | null): QueueMetricType {
  if (value !== 'completed' && value !== 'failed') {
    throw new Error('Metrics type must be completed or failed');
  }
  return value;
}

function assertRunning(running: boolean): void {
  if (!running) {
    throw new QueueOperationsUnavailableError('Start the managed Bunqueue server before using Queue operations');
  }
}

function ok(body: Record<string, unknown>): RouteResponse {
  return { status: 200, body: { ok: true, ...body } };
}
