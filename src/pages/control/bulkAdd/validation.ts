import type { BulkJobBody } from '@/lib/bq';
import { validateKeepJobsPolicy, validateRepeatObject } from '@/lib/bq/repeatValidation';
import { opaqueHttpIdError } from '@/lib/upstreamPaths';
import { MAX_JOB_DATA_BYTES, MAX_JOB_DATA_CHARS, utf8ByteLength } from '../addJob/data';
import { MAX_GROUP_PRIORITY } from '../addJob/options';
import {
  asBackoff,
  asNum,
  asPlainObject,
  asStr,
  asStringList,
  type BulkDefaults,
  coerceBody,
  numericError,
  type ParseMode,
  parseDedup,
  SPEC_KEYS,
} from './coercion';
import { MAX_BULK_PAYLOAD_BYTES, MAX_DELAY_MS, MAX_DURATION_MS, MAX_JOBS } from './constants';

export function parseBulkDefaults(raw: {
  priority: string;
  maxAttempts: string;
  backoff: string;
  timeout: string;
}): { ok: true; defaults: BulkDefaults } | { ok: false; msg: string } {
  const values: Record<keyof BulkDefaults, unknown> = {
    priority: raw.priority.trim() || undefined,
    maxAttempts: raw.maxAttempts.trim() || undefined,
    backoff: raw.backoff.trim() || undefined,
    timeout: raw.timeout.trim() || undefined,
  };
  const checks: Array<[keyof BulkDefaults, string, number, number]> = [
    ['priority', 'Default priority', -1_000_000, 1_000_000],
    ['maxAttempts', 'Default max attempts', 1, 1000],
    ['backoff', 'Default backoff', 0, MAX_DURATION_MS],
    ['timeout', 'Default timeout', 0, MAX_DURATION_MS],
  ];
  const defaults: BulkDefaults = {};
  for (const [key, label, min, max] of checks) {
    const error = numericError(values[key], label, min, max);
    if (error) return { ok: false, msg: error };
    const value = asNum(values[key]);
    if (value !== undefined) defaults[key] = value;
  }
  return { ok: true, defaults };
}

function specOptionError(raw: Record<string, unknown>): string | null {
  const unknown = Object.keys(raw).filter((key) => !SPEC_KEYS.has(key));
  if (unknown.length) return `unknown job option(s): ${unknown.join(', ')}`;

  const numericChecks: Array<[string, string, number, number]> = [
    ['weight', 'weight', 1, Number.MAX_SAFE_INTEGER],
    ['delay', 'delay', 0, MAX_DELAY_MS],
    ['maxAttempts', 'maxAttempts', 1, 1000],
    ['timeout', 'timeout', 0, MAX_DURATION_MS],
    ['ttl', 'ttl', 0, MAX_DELAY_MS],
    ['stallTimeout', 'stallTimeout', 0, MAX_DURATION_MS],
    ['stackTraceLimit', 'stackTraceLimit', 0, 10_000],
    ['timestamp', 'timestamp', 0, Number.MAX_SAFE_INTEGER],
    ['groupMaxSize', 'groupMaxSize', 1, Number.MAX_SAFE_INTEGER],
  ];
  for (const [key, label, min, max] of numericChecks) {
    const error = numericError(raw[key], label, min, max);
    if (error) return error;
  }

  if (raw.backoff !== undefined) {
    const backoff = asBackoff(raw.backoff);
    if (backoff === undefined) {
      return 'backoff must be a number or {"type":string,"delay":number,"maxDelay"?:number,"jitter"?:0..1} with no extra keys';
    }
    const error = numericError(
      typeof backoff === 'number' ? backoff : backoff.delay,
      'backoff delay',
      0,
      MAX_DURATION_MS
    );
    if (error) return error;
    if (typeof backoff === 'object' && backoff.maxDelay !== undefined) {
      const maxDelayError = numericError(backoff.maxDelay, 'backoff maxDelay', 0, MAX_DURATION_MS);
      if (maxDelayError) return maxDelayError;
    }
  }

  if (raw.repeat !== undefined) {
    const repeatObject = asPlainObject<Record<string, unknown>>(raw.repeat);
    if (!repeatObject) return 'repeat must be an object';
    const repeat = validateRepeatObject(repeatObject);
    if (!repeat.ok) return repeat.error;
    if (asStr(raw.jobId) !== undefined || asStr(raw.customId) !== undefined) {
      return 'repeat jobs cannot use jobId/customId; use repeat.jobId instead';
    }
    if (Array.isArray(raw.dependsOn) && raw.dependsOn.length > 0) {
      return 'repeat jobs cannot participate in dependsOn relationships';
    }
  }
  if (raw.dedup !== undefined) {
    const dedup = parseDedup(raw.dedup);
    if (!dedup.ok) return `dedup ${dedup.msg}`;
    if (asStr(raw.uniqueKey) === undefined) return 'dedup requires a non-empty uniqueKey';
  }

  // An invalid name would be coerced away and silently route the job to the
  // queue's default handler.
  if (raw.name !== undefined) {
    const name = asStr(raw.name);
    if (name === undefined || name.length > 256) {
      return 'name must be a non-empty string (or finite number) of at most 256 characters';
    }
  }
  for (const key of ['durable', 'lifo']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') return `${key} must be a boolean`;
  }
  for (const key of ['removeOnComplete', 'removeOnFail'] as const) {
    const keep = validateKeepJobsPolicy(raw[key], key);
    if (!keep.ok) return keep.error;
  }
  for (const key of ['jobId', 'customId', 'uniqueKey']) {
    const value = raw[key];
    if (value === undefined) continue;
    const string = asStr(value);
    if (string === undefined || string.length > 1024) {
      return `${key} must be a non-empty string (or finite numeric id) of at most 1024 characters`;
    }
    if ((key === 'jobId' || key === 'customId') && opaqueHttpIdError(string)) {
      return `${key}: ${opaqueHttpIdError(string)}`;
    }
  }
  const jobId = asStr(raw.jobId);
  const customId = asStr(raw.customId);
  if (jobId !== undefined && customId !== undefined && jobId !== customId) {
    return 'jobId and customId disagree; provide only one spelling';
  }

  if (raw.groupId !== undefined) {
    const groupId = asStr(raw.groupId);
    if (groupId === undefined || groupId.length > 256 || groupId.includes('\0')) {
      return 'groupId must be a non-empty string of at most 256 characters without NUL';
    }
  }
  if (raw.groupMaxSize !== undefined && raw.groupId === undefined) {
    return 'groupMaxSize requires groupId';
  }
  const priorityError = numericError(
    raw.priority,
    raw.groupId === undefined ? 'priority' : 'group priority',
    raw.groupId === undefined ? -1_000_000 : 0,
    raw.groupId === undefined ? 1_000_000 : MAX_GROUP_PRIORITY
  );
  if (priorityError) return priorityError;
  for (const key of ['tags', 'dependsOn'] as const) {
    if (raw[key] === undefined) continue;
    const list = asStringList(raw[key]);
    const maxLength = key === 'tags' ? 256 : 1024;
    if (!list || list.some((item) => item.length > maxLength)) {
      return `${key} must be an array of non-empty strings of at most ${maxLength} characters`;
    }
    if (key === 'dependsOn') {
      const unsupported = list.find((item) => opaqueHttpIdError(item));
      if (unsupported) return `dependsOn ID "${unsupported}": ${opaqueHttpIdError(unsupported)}`;
    }
  }
  return null;
}

export function bulkDependencyError(bodies: BulkJobBody[]): string | null {
  const byId = new Map<string, BulkJobBody>();
  for (const body of bodies) {
    if (!body.jobId) continue;
    if (byId.has(body.jobId)) {
      return `duplicate jobId/customId "${body.jobId}" makes dependency resolution ambiguous`;
    }
    byId.set(body.jobId, body);
  }

  const state = new Map<string, 1 | 2>(); // 1 = visiting, 2 = visited
  for (const start of byId.keys()) {
    if (state.has(start)) continue;
    const stack: Array<{ id: string; next: number }> = [{ id: start, next: 0 }];
    state.set(start, 1);
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const deps = byId.get(top.id)?.dependsOn ?? [];
      if (top.next >= deps.length) {
        state.set(top.id, 2);
        stack.pop();
        continue;
      }
      const dependency = deps[top.next++];
      if (!byId.has(dependency)) continue;
      const depState = state.get(dependency);
      if (depState === 1) {
        return `dependency cycle detected in this batch (involving "${dependency}")`;
      }
      if (depState === undefined) {
        state.set(dependency, 1);
        stack.push({ id: dependency, next: 0 });
      }
    }
  }
  return null;
}

function measureItemDataBytes(data: unknown, index: number): number | string {
  let encoded: string | undefined;
  try {
    encoded = JSON.stringify(data);
  } catch {
    return `Job ${index + 1}: data must be JSON serializable`;
  }
  if (encoded === undefined) {
    return `Job ${index + 1}: data must be JSON serializable`;
  }
  if (encoded.length > MAX_JOB_DATA_CHARS) {
    return `Job ${index + 1}: data exceeds the 10 MiB UTF-8 limit`;
  }
  const encodedBytes = utf8ByteLength(encoded, MAX_JOB_DATA_BYTES);
  if (encodedBytes > MAX_JOB_DATA_BYTES) {
    return `Job ${index + 1}: data exceeds the 10 MiB UTF-8 limit`;
  }
  return encodedBytes;
}

/** Precomputes per-item serialized data byte counts (or error strings) independent of defaults. */
export function measureBulkItemData(items: unknown[], mode: ParseMode): Array<number | string> {
  const entries: Array<number | string> = [];
  let totalDataBytes = 0;
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const data = mode === 'spec' && isJobSpec(item) ? item.data : item;
    const measured = measureItemDataBytes(data, index);
    entries.push(measured);
    if (typeof measured === 'string') continue;
    totalDataBytes += measured;
    if (totalDataBytes > MAX_BULK_PAYLOAD_BYTES) {
      entries[index] = 'Combined job data exceeds the 64 MiB import safety limit';
      break;
    }
  }
  return entries;
}

export function validateBulkItems(
  items: unknown[],
  defaults: BulkDefaults,
  mode: ParseMode,
  measuredDataBytes?: ReadonlyArray<number | string>
): { ok: true; bodies: BulkJobBody[] } | { ok: false; msg: string } {
  if (items.length > MAX_JOBS) {
    return { ok: false, msg: `Too many jobs (${items.length}). Limit is ${MAX_JOBS}.` };
  }
  const bodies: BulkJobBody[] = [];
  let totalDataBytes = 0;
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (mode === 'spec' && isJobSpec(item)) {
      const error = specOptionError(item);
      if (error) return { ok: false, msg: `Job ${index + 1}: ${error}` };
    }
    const body = coerceBody(item, defaults, mode);
    if (body.groupId !== undefined) {
      const priorityError = numericError(body.priority, 'group priority', 0, MAX_GROUP_PRIORITY);
      if (priorityError) return { ok: false, msg: `Job ${index + 1}: ${priorityError}` };
    }
    if (body.groupMaxSize !== undefined && body.groupId === undefined) {
      return { ok: false, msg: `Job ${index + 1}: groupMaxSize requires groupId` };
    }
    const measured =
      measuredDataBytes !== undefined && index < measuredDataBytes.length
        ? measuredDataBytes[index]
        : measureItemDataBytes(body.data, index);
    if (typeof measured === 'string') return { ok: false, msg: measured };
    totalDataBytes += measured;
    if (totalDataBytes > MAX_BULK_PAYLOAD_BYTES) {
      return { ok: false, msg: 'Combined job data exceeds the 64 MiB import safety limit' };
    }
    bodies.push(body);
  }
  const dependencyError = bulkDependencyError(bodies);
  return dependencyError ? { ok: false, msg: dependencyError } : { ok: true, bodies };
}

const isJobSpec = (item: unknown): item is Record<string, unknown> =>
  item != null && typeof item === 'object' && !Array.isArray(item) && 'data' in item;
