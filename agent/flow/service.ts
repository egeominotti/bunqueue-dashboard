import { FlowProducer, TcpConnectionPool } from 'bunqueue/client';
import type { ServerConfig } from '../manager';
import { managedConnection } from '../managedConnection';
import { assertFlowOperationAllowed, assertFlowOperationState } from '../../shared/flowOperationPolicy';
import { serializeFlowNode, serializeFlowNodes } from './serialize';
import {
  asFlowRecord,
  assertFlowBodySize,
  type FlowProgressWireValue,
  parseFlowCreateRequest,
  parseFlowParentResultRequest,
  validateFlowTarget,
  validateMutationPayload,
} from './validation';
import type {
  FlowDependenciesOptions,
  FlowInspectOperation,
  FlowJobTarget,
  FlowMutationOperation,
} from './types';

export async function createFlow(config: ServerConfig, input: unknown): Promise<unknown> {
  assertFlowBodySize(input);
  const request = parseFlowCreateRequest(input);
  const producer = producerFor(config);
  try {
    switch (request.operation) {
      case 'add':
        return { operation: request.operation, root: await serializeFlowNode(await producer.add(request.flow, request.options)) };
      case 'addBulk':
        return { operation: request.operation, roots: await serializeFlowNodes(await producer.addBulk(request.flows)) };
      case 'addChain':
        return { operation: request.operation, ...(await producer.addChain(request.steps)) };
      case 'addBulkThen':
        return { operation: request.operation, ...(await producer.addBulkThen(request.parallel, request.final)) };
      case 'addTree':
        return { operation: request.operation, ...(await producer.addTree(request.root)) };
      default:
        throw new Error('Unknown FlowProducer create operation');
    }
  } finally {
    await producer.close();
  }
}

export async function readFlow(
  config: ServerConfig,
  target: FlowJobTarget & { depth?: number; maxChildren?: number }
): Promise<unknown> {
  validateFlowTarget(target);
  const producer = producerFor(config);
  try {
    const node = await producer.getFlow(target);
    return node ? { flow: await serializeFlowNode(node) } : { flow: null };
  } finally {
    await producer.close();
  }
}

export async function readParentResults(config: ServerConfig, input: unknown): Promise<unknown> {
  assertFlowBodySize(input);
  const request = parseFlowParentResultRequest(input);
  const producer = producerFor(config);
  try {
    if (request.operation === 'getParentResult') {
      const value = await producer.getParentResult(request.parentId);
      return { operation: request.operation, parentId: request.parentId, value };
    }
    const values = await producer.getParentResults(request.parentIds);
    return { operation: request.operation, entries: Array.from(values.entries()) };
  } finally {
    await producer.close();
  }
}

export async function inspectFlowJob(
  config: ServerConfig,
  target: FlowJobTarget,
  operation: FlowInspectOperation,
  options?: FlowDependenciesOptions
): Promise<unknown> {
  const { producer, job } = await loadJob(config, target);
  try {
    switch (operation) {
      case 'getState': return { state: await job.getState() };
      case 'isWaiting': return { matches: await job.isWaiting() };
      case 'isActive': return { matches: await job.isActive() };
      case 'isDelayed': return { matches: await job.isDelayed() };
      case 'isCompleted': return { matches: await job.isCompleted() };
      case 'isFailed': return { matches: await job.isFailed() };
      case 'isWaitingChildren': return { matches: await job.isWaitingChildren() };
      case 'toJSON': return { job: job.toJSON() };
      case 'asJSON': return { job: job.asJSON() };
      case 'getChildrenValues': return { values: await job.getChildrenValues() };
      case 'getDependencies': return { dependencies: await job.getDependencies(options) };
      case 'getDependenciesCount': return { counts: await job.getDependenciesCount() };
      case 'getFailedChildrenValues': return { values: await job.getFailedChildrenValues() };
      case 'getIgnoredChildrenFailures': return { values: await job.getIgnoredChildrenFailures() };
      default: throw new Error('Unknown flow inspection operation');
    }
  } finally {
    await producer.close();
  }
}

export async function mutateFlowJob(
  config: ServerConfig,
  target: FlowJobTarget,
  operation: FlowMutationOperation,
  input: unknown
): Promise<unknown> {
  assertFlowOperationAllowed(operation);
  assertFlowBodySize(input);
  const payload = asFlowRecord(input);
  const progressWire = validateMutationPayload(operation, payload);
  if (operation === 'updateProgress') {
    validateFlowTarget(target);
    await updateProgress(config, target, progressWire!);
    return { applied: true };
  }
  const { producer, job } = await loadJob(config, target);
  try {
    if (['promote', 'changeDelay', 'changePriority'].includes(operation)) {
      assertFlowOperationState(operation, await job.getState());
    }
    switch (operation) {
      case 'removeChildDependency': return { removed: await job.removeChildDependency() };
      case 'removeUnprocessedChildren': await job.removeUnprocessedChildren(); break;
      case 'updateData': await job.updateData(payload.data); break;
      case 'log': await job.log(payload.message as string); break;
      case 'changeDelay': await job.changeDelay(payload.delay as number); break;
      case 'changePriority': await job.changePriority({ priority: payload.priority as number, ...(payload.lifo === undefined ? {} : { lifo: payload.lifo as boolean }) }); break;
      case 'clearLogs': await job.clearLogs(payload.keepLogs as number | undefined); break;
      case 'removeDeduplicationKey': return { removed: await job.removeDeduplicationKey() };
      case 'retry': await job.retry(); break;
      case 'promote': await job.promote(); break;
      case 'remove': await job.remove(); break;
      default: throw new Error('Unknown flow mutation operation');
    }
    return { applied: true };
  } finally {
    await producer.close();
  }
}

function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('Flow wait aborted');
}

export async function waitForFlowJob(
  config: ServerConfig,
  target: FlowJobTarget,
  ttl: number,
  signal?: AbortSignal
): Promise<unknown> {
  if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > 60_000) {
    throw new Error('Flow wait TTL must be an integer from 1 to 60000 ms');
  }
  if (signal?.aborted) throw abortReason(signal);
  const { producer, job, detachAbort } = await loadJob(
    config,
    target,
    flowWaitTransportOptions(ttl),
    signal
  );
  try {
    if (signal?.aborted) throw abortReason(signal);
    const value = await job.waitUntilFinished(undefined, ttl);
    if (signal?.aborted) throw abortReason(signal);
    return { value };
  } catch (error) {
    if (signal?.aborted) throw abortReason(signal);
    throw error;
  } finally {
    detachAbort();
    await producer.close().catch(() => undefined);
  }
}

export function flowWaitTransportOptions(ttl: number) {
  return { commandTimeout: ttl + 5_000, poolSize: 1 as const };
}

function producerFor(
  config: ServerConfig,
  overrides?: { commandTimeout: number; poolSize: 1 }
): FlowProducer {
  return new FlowProducer({ connection: { ...connectionFor(config), poolSize: 1, ...overrides } });
}

function connectionFor(config: ServerConfig) {
  return managedConnection(config);
}

async function loadJob(
  config: ServerConfig,
  target: FlowJobTarget,
  connectionOverrides?: { commandTimeout: number; poolSize: 1 },
  signal?: AbortSignal
) {
  validateFlowTarget(target);
  if (signal?.aborted) throw abortReason(signal);
  const producer = producerFor(config, connectionOverrides);
  const onAbort = () => {
    void producer.close().catch(() => undefined);
  };
  const detachAbort = () => {
    signal?.removeEventListener('abort', onAbort);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    if (signal?.aborted) {
      onAbort();
      throw abortReason(signal);
    }
    const node = await producer.getFlow({ ...target, depth: 0, maxChildren: 0 });
    if (signal?.aborted) throw abortReason(signal);
    if (!node) throw new Error(`Flow job ${target.id} was not found in queue ${target.queueName}`);
    return { producer, job: node.job, detachAbort };
  } catch (error) {
    detachAbort();
    await producer.close().catch(() => undefined);
    if (signal?.aborted) throw abortReason(signal);
    throw error;
  }
}

async function updateProgress(
  config: ServerConfig,
  target: FlowJobTarget,
  wire: FlowProgressWireValue
): Promise<void> {
  const tcp = new TcpConnectionPool({ ...connectionFor(config), poolSize: 1 });
  try {
    const existing = await tcp.send({ cmd: 'GetJob', id: target.id });
    if (existing.ok !== true) {
      if (existing.error === 'Job not found') {
        throw new Error(`Flow job ${target.id} was not found in queue ${target.queueName}`);
      }
      throw new Error(
        typeof existing.error === 'string' ? existing.error : `Unable to fetch flow job ${target.id}`
      );
    }
    const job = existing.job as { queue?: unknown } | undefined;
    if (!job || typeof job !== 'object' || job.queue !== target.queueName) {
      throw new Error(`Flow job ${target.id} was not found in queue ${target.queueName}`);
    }
    const response = await tcp.send({
      cmd: 'Progress',
      id: target.id,
      progress: wire.progress,
      message: wire.message,
    });
    if (response.ok !== true) {
      throw new Error(
        typeof response.error === 'string' ? response.error : 'Flow updateProgress failed'
      );
    }
  } finally {
    tcp.close();
  }
}
