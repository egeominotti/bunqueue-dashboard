import type { KeepJobsPolicy, RepeatOptions } from './types';

export const MAX_REPEAT_MS = 365 * 24 * 60 * 60 * 1000;
export const MAX_BACKOFF_MAX_DELAY_MS = 86_400_000;
const MAX_DATE_MS = 8_640_000_000_000_000;

const ALLOWED_REPEAT_KEYS = new Set([
  'every',
  'pattern',
  'limit',
  'tz',
  'startDate',
  'endDate',
  'immediately',
  'offset',
  'jobId',
]);

const ALLOWED_BACKOFF_KEYS = new Set(['type', 'delay', 'maxDelay', 'jitter']);
const ALLOWED_KEEP_JOBS_KEYS = new Set(['age', 'count', 'limit']);
const ISO_DATE_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function parseRepeatDate(
  value: unknown,
  field: 'startDate' | 'endDate'
): { ok: true; ms: number | undefined } | { ok: false; error: string } {
  const err = `Repeat "${field}" must be a finite integer timestamp or valid ISO date string`;
  if (value === undefined) return { ok: true, ms: undefined };
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_DATE_MS) {
      return { ok: false, error: err };
    }
    return { ok: true, ms: value };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 64 || !ISO_DATE_RE.test(trimmed)) {
      return { ok: false, error: err };
    }
    const ms = Date.parse(trimmed);
    if (!Number.isFinite(ms) || Math.abs(ms) > MAX_DATE_MS) {
      return { ok: false, error: err };
    }
    return { ok: true, ms };
  }
  return { ok: false, error: err };
}

/**
 * Validate a Bunqueue 2.9.23 RepeatOptions object reading every property at most
 * once and normalizing ISO startDate/endDate values to epoch ms numbers for the
 * Bunqueue HTTP/TCP wire contract.
 */
export function validateRepeatObject(
  value: unknown
): { ok: true; repeat: RepeatOptions } | { ok: false; error: string } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'Repeat must be an object with "every" or "pattern"' };
  }
  const raw = value as Record<string, unknown>;
  const unsupported = Object.keys(raw).filter((key) => !ALLOWED_REPEAT_KEYS.has(key));
  if (unsupported.length) {
    return { ok: false, error: `Unsupported repeat option(s): ${unsupported.join(', ')}` };
  }

  const every = raw.every;
  const pattern = raw.pattern;
  const limit = raw.limit;
  const tz = raw.tz;
  const startDate = raw.startDate;
  const endDate = raw.endDate;
  const immediately = raw.immediately;
  const offset = raw.offset;
  const jobId = raw.jobId;

  const hasEvery = every !== undefined;
  const hasPattern = pattern !== undefined;
  if (!hasEvery && !hasPattern) {
    return { ok: false, error: 'Repeat requires either "every" or "pattern"' };
  }
  if (
    hasEvery &&
    (typeof every !== 'number' ||
      !Number.isSafeInteger(every) ||
      every < 1 ||
      every > MAX_REPEAT_MS)
  ) {
    return {
      ok: false,
      error: `Repeat "every" must be a whole number from 1 to ${MAX_REPEAT_MS} ms`,
    };
  }
  let trimmedPattern: string | undefined;
  if (hasPattern) {
    if (typeof pattern !== 'string' || pattern.trim().length === 0 || pattern.length > 256) {
      return {
        ok: false,
        error: 'Repeat "pattern" must be a non-empty string of at most 256 characters',
      };
    }
    trimmedPattern = pattern.trim();
  }
  if (hasEvery && hasPattern) {
    return { ok: false, error: 'Repeat requires either "every" or "pattern", not both' };
  }

  if (
    limit !== undefined &&
    (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1)
  ) {
    return { ok: false, error: 'Repeat "limit" must be a whole number of at least 1' };
  }
  let trimmedTz: string | undefined;
  if (tz !== undefined) {
    if (typeof tz !== 'string' || tz.trim().length === 0 || tz.length > 128) {
      return {
        ok: false,
        error: 'Repeat "tz" must be a non-empty string of at most 128 characters',
      };
    }
    trimmedTz = tz.trim();
  }
  const start = parseRepeatDate(startDate, 'startDate');
  if (!start.ok) return start;
  const end = parseRepeatDate(endDate, 'endDate');
  if (!end.ok) return end;
  if (start.ms !== undefined && end.ms !== undefined && end.ms < start.ms) {
    return {
      ok: false,
      error: 'Repeat "endDate" must be greater than or equal to "startDate"',
    };
  }
  if (immediately !== undefined && typeof immediately !== 'boolean') {
    return { ok: false, error: 'Repeat "immediately" must be a boolean' };
  }
  if (
    offset !== undefined &&
    (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0)
  ) {
    return { ok: false, error: 'Repeat "offset" must be a non-negative finite integer' };
  }
  let trimmedJobId: string | undefined;
  if (jobId !== undefined) {
    if (typeof jobId !== 'string' || jobId.trim().length === 0 || jobId.length > 256) {
      return {
        ok: false,
        error: 'Repeat "jobId" must be a non-empty string of at most 256 characters',
      };
    }
    trimmedJobId = jobId.trim();
  }

  const repeat: RepeatOptions = {
    ...(hasEvery ? { every: every as number } : {}),
    ...(trimmedPattern !== undefined ? { pattern: trimmedPattern } : {}),
    ...(limit !== undefined ? { limit: limit as number } : {}),
    ...(trimmedTz !== undefined ? { tz: trimmedTz } : {}),
    ...(start.ms !== undefined ? { startDate: start.ms } : {}),
    ...(end.ms !== undefined ? { endDate: end.ms } : {}),
    ...(typeof immediately === 'boolean' ? { immediately } : {}),
    ...(offset !== undefined ? { offset: offset as number } : {}),
    ...(trimmedJobId !== undefined ? { jobId: trimmedJobId } : {}),
  };
  return { ok: true, repeat };
}

export function normalizeSafeRepeat(repeat: unknown): RepeatOptions | undefined {
  if (repeat === undefined) return undefined;
  const result = validateRepeatObject(repeat);
  if (!result.ok) throw new TypeError(result.error);
  return result.repeat;
}

export function assertRepeatRelations(
  raw: Record<string, unknown>,
  idField: 'jobId' | 'customId'
): void {
  if (raw.repeat === undefined) return;
  if (raw[idField] !== undefined) {
    throw new TypeError(`repeat jobs cannot use ${idField}; use repeat.jobId instead`);
  }
  if (Array.isArray(raw.dependsOn) && raw.dependsOn.length > 0) {
    throw new TypeError('repeat jobs cannot participate in dependsOn relationships');
  }
}

export function assertSafeBackoff(backoff: unknown): void {
  if (backoff === undefined) return;
  if (typeof backoff === 'number') {
    if (!Number.isFinite(backoff) || backoff < 0) {
      throw new TypeError('Backoff must be a non-negative finite number');
    }
    return;
  }
  if (backoff === null || typeof backoff !== 'object' || Array.isArray(backoff)) {
    throw new TypeError(
      'Backoff must be a non-negative number or { type, delay, maxDelay? } object'
    );
  }
  const raw = backoff as Record<string, unknown>;
  const unsupported = Object.keys(raw).filter((key) => !ALLOWED_BACKOFF_KEYS.has(key));
  if (unsupported.length) {
    throw new TypeError(`Unsupported backoff option(s): ${unsupported.join(', ')}`);
  }
  const type = raw.type;
  const delay = raw.delay;
  const maxDelay = raw.maxDelay;
  const jitter = raw.jitter;
  if (typeof type !== 'string' || type.trim().length === 0 || type.length > 128) {
    throw new TypeError(
      'Backoff "type" must be a non-empty strategy name (e.g. "fixed" or "exponential")'
    );
  }
  if (typeof delay !== 'number' || !Number.isFinite(delay) || delay < 0) {
    throw new TypeError('Backoff "delay" must be a non-negative finite number');
  }
  if (
    maxDelay !== undefined &&
    (typeof maxDelay !== 'number' ||
      !Number.isFinite(maxDelay) ||
      maxDelay < 0 ||
      maxDelay > MAX_BACKOFF_MAX_DELAY_MS)
  ) {
    throw new TypeError(
      `Backoff "maxDelay" must be a finite number from 0 to ${MAX_BACKOFF_MAX_DELAY_MS} ms`
    );
  }
  if (
    jitter !== undefined &&
    (typeof jitter !== 'number' || !Number.isFinite(jitter) || jitter < 0 || jitter > 1)
  ) {
    throw new TypeError('Backoff "jitter" must be a finite number from 0 to 1');
  }
}

export function validateKeepJobsPolicy(
  value: unknown,
  field = 'KeepJobs'
): { ok: true; policy: KeepJobsPolicy | undefined } | { ok: false; error: string } {
  if (value === undefined) return { ok: true, policy: undefined };
  if (typeof value === 'boolean') return { ok: true, policy: value };
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < -1) {
      return { ok: false, error: `${field} number must be a whole integer >= -1` };
    }
    return { ok: true, policy: value };
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {
      ok: false,
      error: `${field} must be a boolean, integer >= -1, or { age?, count?, limit? }`,
    };
  }
  const raw = value as Record<string, unknown>;
  const unsupported = Object.keys(raw).filter((key) => !ALLOWED_KEEP_JOBS_KEYS.has(key));
  if (unsupported.length) {
    return { ok: false, error: `${field} has unsupported option(s): ${unsupported.join(', ')}` };
  }
  if (
    raw.age !== undefined &&
    (typeof raw.age !== 'number' || !Number.isFinite(raw.age) || raw.age < 0)
  ) {
    return { ok: false, error: `${field}.age must be a non-negative finite number of seconds` };
  }
  if (
    raw.count !== undefined &&
    (typeof raw.count !== 'number' || !Number.isSafeInteger(raw.count) || raw.count < -1)
  ) {
    return { ok: false, error: `${field}.count must be a whole integer >= -1` };
  }
  if (
    raw.limit !== undefined &&
    (typeof raw.limit !== 'number' || !Number.isSafeInteger(raw.limit) || raw.limit < 1)
  ) {
    return { ok: false, error: `${field}.limit must be a positive whole integer` };
  }
  return {
    ok: true,
    policy: {
      ...(raw.age !== undefined ? { age: raw.age as number } : {}),
      ...(raw.count !== undefined ? { count: raw.count as number } : {}),
      ...(raw.limit !== undefined ? { limit: raw.limit as number } : {}),
    },
  };
}

export function assertSafeKeepJobs(value: unknown, field: string): void {
  const result = validateKeepJobsPolicy(value, field);
  if (!result.ok) throw new TypeError(result.error);
}
