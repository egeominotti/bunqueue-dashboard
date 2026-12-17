import type { Backoff, DedupOptions, RepeatOptions } from '@/lib/bq';
import { validateRepeatObject } from '@/lib/bq/repeatValidation';
import type { CloneJobState } from '@/lib/cloneJob';
import { queueHttpPathError } from '@/lib/upstreamPaths';

export const MAX_DELAY_MS = 365 * 24 * 60 * 60 * 1000;
export const MAX_DURATION_MS = 24 * 60 * 60 * 1000;
export const MAX_GROUP_PRIORITY = 2_097_151;

interface AddJobNumericInput {
  priority: string;
  weight?: string;
  delay: string;
  maxAttempts: string;
  backoff: string;
  backoffMaxDelay?: string;
  timeout: string;
  ttl?: string;
  groupMaxSize?: string;
  stallTimeout?: string;
  stackTraceLimit?: string;
  dedupTtl?: string;
}

interface AddJobNumericOptions {
  priority?: number;
  weight?: number;
  delay?: number;
  maxAttempts?: number;
  backoff?: number;
  backoffMaxDelay?: number;
  timeout?: number;
  ttl?: number;
  groupMaxSize?: number;
  stallTimeout?: number;
  stackTraceLimit?: number;
  dedupTtl?: number;
}

export function parseAddJobNumbers(
  raw: AddJobNumericInput,
  grouped = false
): { ok: true; options: AddJobNumericOptions } | { ok: false; msg: string } {
  const rules: Array<{
    key: keyof AddJobNumericInput;
    label: string;
    min: number;
    max: number;
  }> = [
    {
      key: 'priority',
      label: grouped ? 'Group priority' : 'Priority',
      min: grouped ? 0 : -1_000_000,
      max: grouped ? MAX_GROUP_PRIORITY : 1_000_000,
    },
    { key: 'weight', label: 'Weight', min: 1, max: Number.MAX_SAFE_INTEGER },
    { key: 'delay', label: 'Delay', min: 0, max: MAX_DELAY_MS },
    { key: 'maxAttempts', label: 'Max attempts', min: 1, max: 1000 },
    { key: 'backoff', label: 'Backoff', min: 0, max: MAX_DURATION_MS },
    { key: 'backoffMaxDelay', label: 'Backoff max delay', min: 0, max: MAX_DURATION_MS },
    { key: 'timeout', label: 'Timeout', min: 0, max: MAX_DURATION_MS },
    { key: 'ttl', label: 'TTL', min: 0, max: MAX_DELAY_MS },
    { key: 'groupMaxSize', label: 'Group max size', min: 1, max: Number.MAX_SAFE_INTEGER },
    { key: 'stallTimeout', label: 'Stall timeout', min: 0, max: MAX_DURATION_MS },
    { key: 'stackTraceLimit', label: 'Stack trace limit', min: 0, max: 10_000 },
    { key: 'dedupTtl', label: 'Dedup TTL', min: 1, max: MAX_DELAY_MS },
  ];
  const options: AddJobNumericOptions = {};
  for (const rule of rules) {
    const text = (raw[rule.key] ?? '').trim();
    if (!text) continue;
    const value = Number(text);
    if (!Number.isFinite(value)) return { ok: false, msg: `${rule.label} must be a number` };
    if (!Number.isSafeInteger(value)) {
      return { ok: false, msg: `${rule.label} must be a whole, safe integer` };
    }
    if (value < rule.min || value > rule.max) {
      return { ok: false, msg: `${rule.label} must be between ${rule.min} and ${rule.max}` };
    }
    options[rule.key] = value;
  }
  return { ok: true, options };
}

export function queueNameError(queue: string): string | null {
  const error = queueHttpPathError(queue);
  return !queue && error ? 'Choose a queue' : error;
}

/**
 * Bunqueue's base retry delay when a job omits one. A strategy without a delay is
 * sent with this value: 2.9.11+ would apply it anyway, and 2.9.10 lost such a job
 * on a SQLite NOT NULL, so stating it keeps older brokers safe.
 */
export const SERVER_DEFAULT_BACKOFF_MS = 1000;

export function resolveBackoff(
  delayMs: number | undefined,
  type: '' | 'fixed' | 'exponential' | (string & {}),
  maxDelayMs?: number,
  jitter?: number
): { ok: true; backoff: Backoff | undefined } | { ok: false; msg: string } {
  const strategy = type.trim();
  if (maxDelayMs != null && !strategy) {
    return {
      ok: false,
      msg: 'Backoff max delay requires a backoff strategy (fixed or exponential)',
    };
  }
  if (jitter != null && !strategy) {
    return {
      ok: false,
      msg: 'Backoff jitter requires a backoff strategy (fixed or exponential)',
    };
  }
  if (jitter != null && (!Number.isFinite(jitter) || jitter < 0 || jitter > 1)) {
    return { ok: false, msg: 'Backoff jitter must be between 0 and 1' };
  }
  if (delayMs == null && !strategy) return { ok: true, backoff: undefined };
  if (!strategy) return { ok: true, backoff: delayMs };
  return {
    ok: true,
    backoff: {
      type: strategy,
      delay: delayMs ?? SERVER_DEFAULT_BACKOFF_MS,
      ...(maxDelayMs != null ? { maxDelay: maxDelayMs } : {}),
      ...(jitter != null ? { jitter } : {}),
    },
  };
}

export function parseRepeat(
  text: string
): { ok: true; repeat: RepeatOptions | undefined } | { ok: false; msg: string } {
  if (!text.trim()) return { ok: true, repeat: undefined };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    return { ok: false, msg: `Repeat is not valid JSON: ${(error as Error).message}` };
  }
  const result = validateRepeatObject(parsed);
  return result.ok ? { ok: true, repeat: result.repeat } : { ok: false, msg: result.error };
}

export interface StructuredRepeatInput {
  every: string;
  pattern: string;
  limit: string;
  tz: string;
  startDate: string;
  endDate: string;
  immediately: boolean;
}

function parseDateTimeInput(
  raw: string,
  label: string
): { ok: true; ms?: number } | { ok: false; msg: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true };
  const ms = new Date(trimmed).getTime();
  if (!Number.isFinite(ms)) return { ok: false, msg: `${label} is not a valid date/time` };
  return { ok: true, ms: Math.trunc(ms) };
}

export function parseStructuredRepeat(
  input: StructuredRepeatInput
): { ok: true; repeat: RepeatOptions | undefined } | { ok: false; msg: string } {
  const everyRaw = input.every.trim();
  const pattern = input.pattern.trim();
  const limitRaw = input.limit.trim();
  const tz = input.tz.trim();
  const hasAny =
    Boolean(
      everyRaw || pattern || limitRaw || tz || input.startDate.trim() || input.endDate.trim()
    ) || input.immediately;
  if (!hasAny) return { ok: true, repeat: undefined };

  const start = parseDateTimeInput(input.startDate, 'Repeat start date');
  if (!start.ok) return start;
  const end = parseDateTimeInput(input.endDate, 'Repeat end date');
  if (!end.ok) return end;

  const candidate: Record<string, unknown> = {};
  if (everyRaw) candidate.every = Number(everyRaw);
  if (pattern) candidate.pattern = pattern;
  if (limitRaw) candidate.limit = Number(limitRaw);
  if (tz) candidate.tz = tz;
  if (start.ms !== undefined) candidate.startDate = start.ms;
  if (end.ms !== undefined) candidate.endDate = end.ms;
  if (input.immediately) candidate.immediately = true;

  const validated = validateRepeatObject(candidate);
  return validated.ok
    ? { ok: true, repeat: validated.repeat }
    : { ok: false, msg: validated.error };
}

export function resolveDedupOptions(
  dedupTtl: number | undefined,
  dedupExtend: boolean,
  dedupReplace: boolean,
  uniqueKey: string,
  dedupKeepLastIfActive = false
): { ok: true; dedup?: DedupOptions } | { ok: false; msg: string } {
  const hasDedup = dedupTtl !== undefined || dedupExtend || dedupReplace || dedupKeepLastIfActive;
  if (!hasDedup) return { ok: true };
  if (dedupExtend && dedupReplace) {
    return { ok: false, msg: 'Dedup extend and replace are mutually exclusive' };
  }
  if (dedupExtend && dedupTtl === undefined) {
    return { ok: false, msg: 'Dedup extend requires a TTL' };
  }
  if (!uniqueKey) {
    return { ok: false, msg: 'Dedup options require a Unique key' };
  }
  return {
    ok: true,
    dedup: {
      ...(dedupTtl !== undefined ? { ttl: dedupTtl } : {}),
      ...(dedupExtend ? { extend: true } : {}),
      ...(dedupReplace ? { replace: true } : {}),
      ...(dedupKeepLastIfActive ? { keepLastIfActive: true } : {}),
    },
  };
}

type CloneOptions = CloneJobState['clone']['options'];

export interface AddJobCloneDefaults {
  backoff: string;
  backoffType: '' | 'fixed' | 'exponential' | (string & {});
  tags: string;
  groupId: string;
  ttl: string;
}

export function addJobCloneDefaults(options: CloneOptions): AddJobCloneDefaults {
  const embeddedConfig = typeof options.backoff === 'object' ? options.backoff : undefined;
  const config = options.backoffConfig ?? embeddedConfig;
  return {
    backoff: numberString(
      config?.delay ?? (typeof options.backoff === 'number' ? options.backoff : undefined)
    ),
    backoffType: config?.type ?? '',
    tags: options.tags?.join(', ') ?? '',
    groupId: options.groupId ?? '',
    ttl: numberString(options.ttl),
  };
}

export const numberString = (value: number | undefined): string =>
  value == null ? '' : String(value);
