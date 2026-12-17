import type { ServerConfig } from '../agent/manager';
import type { QueueGroupSnapshot, QueueOperationsPort } from '../agent/queue/types';
import { assert } from './flowRuntimeSupport';

/** Bunqueue group admin reads: stored meta, paused status, and the status-filtered group list. */
export async function validatePausedGroupAdmin(
  runtime: QueueOperationsPort,
  config: ServerConfig,
  queueName: string,
  groupId: string,
  configured: QueueGroupSnapshot
): Promise<void> {
  assert(configured.meta.concurrency === 2, 'group concurrency meta was not readable');
  assert(
    configured.meta.limit?.max === 5 && configured.meta.limit.duration === 60_000,
    'group rate-limit meta was not readable'
  );
  const paused = await runtime.group(config, queueName, groupId);
  assert(paused.paused, 'group pause was not readable');
  assert(paused.status === 'paused', `paused group reported status ${String(paused.status)}`);
  const pausedList = await runtime.groups(config, queueName, 'paused', 0, 99);
  assert(pausedList.counts.paused >= 1, 'paused group count was not readable');
  assert(
    pausedList.groups.some((group) => group.id === groupId && group.status === 'paused'),
    'paused group was missing from the status-filtered group list'
  );
}

/** `setGroupConcurrency({ ttlSeconds })` applies at once and reverts on its own. */
export async function validateExpiringGroupConcurrency(
  runtime: QueueOperationsPort,
  config: ServerConfig,
  queueName: string,
  groupId: string
): Promise<void> {
  const allGroups = await runtime.groups(config, queueName, undefined, 0, 99);
  assert(allGroups.total >= 1, 'group list total was not readable');
  await runtime.setGroupConcurrency(config, queueName, groupId, 3, 1);
  assert(
    (await runtime.group(config, queueName, groupId)).concurrency === 3,
    'expiring group concurrency was not applied'
  );
  await Bun.sleep(1_500);
  assert(
    (await runtime.group(config, queueName, groupId)).concurrency === null,
    'expiring group concurrency did not revert after ttlSeconds'
  );
}
