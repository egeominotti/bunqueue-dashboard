import type { CronJobOptions } from '@/lib/bq';
import { MAX_DELAY_MS, MAX_DURATION_MS, resolveBackoff } from '../addJob/options';
import { parseBackoffJitter } from '../addJob/retentionOptions';

export interface CronJobOptionFields {
  jobMaxAttempts: string;
  jobBackoff: string;
  jobBackoffType?: '' | 'fixed' | 'exponential' | (string & {});
  jobBackoffMaxDelay?: string;
  jobBackoffJitter?: string;
  jobTimeout: string;
  jobDelay: string;
  jobStallTimeout: string;
  jobRemoveOnComplete: boolean;
  jobRemoveOnFail: boolean;
}

export function parseOptionalWhole(
  raw: string,
  label: string,
  min: number,
  max: number
): { ok: true; value?: number } | { ok: false; msg: string } {
  if (!raw.trim()) return { ok: true };
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    return { ok: false, msg: `${label} must be a whole number from ${min} to ${max}` };
  }
  return { ok: true, value };
}

export function buildCronJobOptions(
  values: CronJobOptionFields
): { ok: true; jobOptions?: CronJobOptions } | { ok: false; msg: string } {
  const checks: Array<{
    raw: string;
    label: string;
    min: number;
    max: number;
    key: keyof Pick<CronJobOptions, 'maxAttempts' | 'timeout' | 'delay' | 'stallTimeout'>;
  }> = [
    {
      raw: values.jobMaxAttempts,
      label: 'Spawned-job max attempts',
      min: 1,
      max: 1000,
      key: 'maxAttempts',
    },
    {
      raw: values.jobTimeout,
      label: 'Spawned-job timeout',
      min: 0,
      max: MAX_DURATION_MS,
      key: 'timeout',
    },
    { raw: values.jobDelay, label: 'Spawned-job delay', min: 0, max: MAX_DELAY_MS, key: 'delay' },
    {
      raw: values.jobStallTimeout,
      label: 'Spawned-job stall timeout',
      min: 0,
      max: MAX_DURATION_MS,
      key: 'stallTimeout',
    },
  ];
  const jobOptions: CronJobOptions = {};
  for (const check of checks) {
    const parsed = parseOptionalWhole(check.raw, check.label, check.min, check.max);
    if (!parsed.ok) return parsed;
    if (parsed.value !== undefined) jobOptions[check.key] = parsed.value;
  }
  const jobBackoff = parseOptionalWhole(
    values.jobBackoff,
    'Spawned-job backoff',
    0,
    MAX_DURATION_MS
  );
  if (!jobBackoff.ok) return jobBackoff;
  const jobBackoffMaxDelay = parseOptionalWhole(
    values.jobBackoffMaxDelay ?? '',
    'Spawned-job backoff max delay',
    0,
    MAX_DURATION_MS
  );
  if (!jobBackoffMaxDelay.ok) return jobBackoffMaxDelay;
  const jobBackoffJitter = parseBackoffJitter(
    values.jobBackoffJitter ?? '',
    'Spawned-job backoff jitter'
  );
  if (!jobBackoffJitter.ok) return jobBackoffJitter;
  const backoff = resolveBackoff(
    jobBackoff.value,
    values.jobBackoffType ?? '',
    jobBackoffMaxDelay.value,
    jobBackoffJitter.jitter
  );
  if (!backoff.ok) return backoff;
  if (backoff.backoff !== undefined) jobOptions.backoff = backoff.backoff;
  if (values.jobRemoveOnComplete) jobOptions.removeOnComplete = true;
  if (values.jobRemoveOnFail) jobOptions.removeOnFail = true;
  return { ok: true, jobOptions: Object.keys(jobOptions).length ? jobOptions : undefined };
}
