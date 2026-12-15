import type { KeepJobsPolicy, RepeatOptions } from '@/lib/bq';
import { parseRepeat, parseStructuredRepeat, type StructuredRepeatInput } from './options';

export function parseBackoffJitter(
  raw: string,
  label = 'Backoff jitter'
): { ok: true; jitter?: number } | { ok: false; msg: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true };
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    return { ok: false, msg: `${label} must be a number between 0 and 1` };
  }
  return { ok: true, jitter: value };
}

export function resolveKeepJobsField(
  immediateToggle: boolean,
  countRaw: string,
  ageRaw: string,
  label: string,
  limitRaw = ''
): { ok: true; value?: KeepJobsPolicy } | { ok: false; msg: string } {
  const countText = countRaw.trim();
  const ageText = ageRaw.trim();
  const limitText = limitRaw.trim();
  if (!countText && !ageText && !limitText) {
    return { ok: true, value: immediateToggle ? true : undefined };
  }
  if (immediateToggle) {
    return {
      ok: false,
      msg: `Use either ${label} immediate removal or retention count/age, not both`,
    };
  }
  let count: number | undefined;
  if (countText) {
    const parsed = Number(countText);
    if (!Number.isSafeInteger(parsed) || parsed < -1) {
      return { ok: false, msg: `${label} retention count must be a whole integer >= -1` };
    }
    count = parsed;
  }
  let age: number | undefined;
  if (ageText) {
    const parsed = Number(ageText);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { ok: false, msg: `${label} retention age (s) must be a non-negative number` };
    }
    age = parsed;
  }
  let limit: number | undefined;
  if (limitText) {
    const parsed = Number(limitText);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      return { ok: false, msg: `${label} retention limit must be a positive whole integer` };
    }
    limit = parsed;
  }
  return {
    ok: true,
    value: {
      ...(count !== undefined ? { count } : {}),
      ...(age !== undefined ? { age } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  };
}

export function resolveKeepJobsPair(values: {
  removeOnComplete: boolean;
  keepCompleteCount: string;
  keepCompleteAge: string;
  keepCompleteLimit?: string;
  removeOnFail: boolean;
  keepFailCount: string;
  keepFailAge: string;
  keepFailLimit?: string;
}): { ok: true; complete?: KeepJobsPolicy; fail?: KeepJobsPolicy } | { ok: false; msg: string } {
  const complete = resolveKeepJobsField(
    values.removeOnComplete,
    values.keepCompleteCount,
    values.keepCompleteAge,
    'Complete',
    values.keepCompleteLimit
  );
  if (!complete.ok) return complete;
  const fail = resolveKeepJobsField(
    values.removeOnFail,
    values.keepFailCount,
    values.keepFailAge,
    'Fail',
    values.keepFailLimit
  );
  if (!fail.ok) return fail;
  return { ok: true, complete: complete.value, fail: fail.value };
}

export function cloneKeepJobsDefaults(policy: KeepJobsPolicy | undefined): {
  remove: boolean;
  count: string;
  age: string;
  limit: string;
} {
  if (typeof policy === 'boolean') return { remove: policy, count: '', age: '', limit: '' };
  if (typeof policy === 'number') {
    if (policy === 0) return { remove: true, count: '', age: '', limit: '' };
    return { remove: false, count: policy > 0 ? String(policy) : '', age: '', limit: '' };
  }
  if (policy && typeof policy === 'object') {
    if (policy.count === 0 && policy.age == null && policy.limit == null) {
      return { remove: true, count: '', age: '', limit: '' };
    }
    return {
      remove: false,
      count: policy.count != null ? String(policy.count) : '',
      age: policy.age != null ? String(policy.age) : '',
      limit: policy.limit != null ? String(policy.limit) : '',
    };
  }
  return { remove: false, count: '', age: '', limit: '' };
}

export function resolveRepeatSubmission(
  structuredInput: StructuredRepeatInput,
  repeatText: string
): { ok: true; repeat?: RepeatOptions } | { ok: false; msg: string } {
  const hasJson = repeatText.trim() !== '';
  const structured = parseStructuredRepeat(structuredInput);
  const hasStructuredFields =
    Boolean(
      structuredInput.every.trim() ||
      structuredInput.pattern.trim() ||
      structuredInput.limit.trim() ||
      structuredInput.tz.trim() ||
      structuredInput.startDate.trim() ||
      structuredInput.endDate.trim()
    ) || structuredInput.immediately;
  if (hasJson && hasStructuredFields) {
    return {
      ok: false,
      msg: 'Use either the structured repeat fields or the Repeat policy JSON, not both',
    };
  }
  return hasJson ? parseRepeat(repeatText) : structured;
}
