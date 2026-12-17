import type { AddJobBody, BackoffObject, BulkJobBody, DedupOptions } from '@/lib/bq';
import { FLOW_METADATA_KEYS } from '@/lib/bq/jobPayload';
import { validateKeepJobsPolicy } from '@/lib/bq/repeatValidation';
import type { JobFull } from '@/lib/bqTypes';

/**
 * Payload handed to Add Job (via router state) when cloning an existing job, so
 * the operator can tweak the data/options and enqueue a FRESH job while the
 * original record stays intact for audit. Distinct from retry/requeue, which
 * re-run the same job with its original payload.
 */
export interface CloneJobState {
  clone: {
    queue: string;
    /** First-class Bunqueue job name, distinct from user data. */
    name?: string;
    /** Pretty-printed JSON of the source job's data, ready for the textarea. */
    dataText: string;
    options: Partial<
      Pick<
        AddJobBody,
        | 'priority'
        | 'weight'
        | 'maxAttempts'
        | 'backoff'
        | 'timeout'
        | 'removeOnComplete'
        | 'removeOnFail'
        | 'ttl'
        | 'tags'
        | 'groupId'
        | 'lifo'
        | 'durable'
      > &
        Pick<BulkJobBody, 'stallTimeout' | 'stackTraceLimit' | 'dedup'>
    > & {
      /**
       * The source job's retry STRATEGY, kept alongside the numeric `backoff`
       * (which stays a plain delay for the form field) so a clone of an
       * exponential job isn't silently downgraded to a flat retry.
       */
      backoffConfig?: BackoffObject;
    };
  };
}

/**
 * A clone is a fresh standalone job: broker-owned flow links (`__parentId`, …)
 * would make clients and the server treat it as a child of the source's parent.
 */
function cloneableData(data: unknown): unknown {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return data;
  const copy = { ...(data as Record<string, unknown>) };
  for (const key of FLOW_METADATA_KEYS) delete copy[key];
  return copy;
}

function extractCloneDedup(job: JobFull): DedupOptions | undefined {
  const rawDedup =
    job.dedup && typeof job.dedup === 'object' && !Array.isArray(job.dedup)
      ? (job.dedup as DedupOptions)
      : undefined;
  const ttl =
    typeof job.deduplicationTtl === 'number'
      ? job.deduplicationTtl
      : typeof rawDedup?.ttl === 'number'
        ? rawDedup.ttl
        : undefined;
  const extend = job.deduplicationExtend === true || rawDedup?.extend === true ? true : undefined;
  const replace =
    job.deduplicationReplace === true || rawDedup?.replace === true ? true : undefined;
  const keepLastIfActive =
    job.deduplicationKeepLastIfActive === true || rawDedup?.keepLastIfActive === true
      ? true
      : undefined;
  if (ttl === undefined && !extend && !replace && !keepLastIfActive) return undefined;
  return {
    ...(ttl !== undefined ? { ttl } : {}),
    ...(extend ? { extend: true } : {}),
    ...(replace ? { replace: true } : {}),
    ...(keepLastIfActive ? { keepLastIfActive: true } : {}),
  };
}

/** Build the router-state clone payload from a loaded job (options carried when present). */
export function buildCloneState(job: JobFull): CloneJobState {
  const options: CloneJobState['clone']['options'] = {};
  if (typeof job.priority === 'number') options.priority = job.priority;
  if (typeof job.weight === 'number' && Number.isSafeInteger(job.weight) && job.weight >= 1) {
    options.weight = job.weight;
  }
  if (typeof job.maxAttempts === 'number') options.maxAttempts = job.maxAttempts;
  if (typeof job.backoff === 'number') options.backoff = job.backoff;
  // A strategy stored without its own delay runs on the job's numeric base.
  const strategyDelay =
    typeof job.backoffConfig?.delay === 'number'
      ? job.backoffConfig.delay
      : typeof job.backoff === 'number'
        ? job.backoff
        : undefined;
  if (
    job.backoffConfig &&
    typeof job.backoffConfig.type === 'string' &&
    strategyDelay !== undefined
  ) {
    options.backoffConfig = {
      type: job.backoffConfig.type,
      delay: strategyDelay,
      ...(typeof job.backoffConfig.maxDelay === 'number'
        ? { maxDelay: job.backoffConfig.maxDelay }
        : {}),
      ...(typeof job.backoffConfig.jitter === 'number' && Number.isFinite(job.backoffConfig.jitter)
        ? { jitter: job.backoffConfig.jitter }
        : {}),
    };
    // The strategy's own delay is the authoritative one for the form.
    if (typeof options.backoff !== 'number') options.backoff = strategyDelay;
  }
  if (typeof job.timeout === 'number') options.timeout = job.timeout;
  const keepComplete = validateKeepJobsPolicy(job.removeOnComplete);
  if (keepComplete.ok && keepComplete.policy !== undefined) {
    options.removeOnComplete = keepComplete.policy;
  }
  const keepFail = validateKeepJobsPolicy(job.removeOnFail);
  if (keepFail.ok && keepFail.policy !== undefined) {
    options.removeOnFail = keepFail.policy;
  }
  if (typeof job.ttl === 'number') options.ttl = job.ttl;
  if (Array.isArray(job.tags) && job.tags.length) options.tags = [...job.tags];
  if (typeof job.groupId === 'string' && job.groupId) options.groupId = job.groupId;
  if (job.lifo === true) options.lifo = true;
  if (job.durable === true) options.durable = true;
  if (typeof job.stallTimeout === 'number') options.stallTimeout = job.stallTimeout;
  if (typeof job.stackTraceLimit === 'number') options.stackTraceLimit = job.stackTraceLimit;
  const dedup = extractCloneDedup(job);
  if (dedup) options.dedup = dedup;
  return {
    clone: {
      queue: job.queue ?? '',
      name: job.name,
      dataText: JSON.stringify(cloneableData(job.data ?? {}), null, 2),
      options,
    },
  };
}
