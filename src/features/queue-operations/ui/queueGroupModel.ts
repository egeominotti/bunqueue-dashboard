export const MAX_GROUP_LIMIT = 1_000_000;
export const MAX_GROUP_PAGE_SIZE = 100;

export function validGroupId(value: string): string | null {
  return value.length >= 1 && value.length <= 256 && !value.includes('\0') ? value : null;
}

export function positiveInteger(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function optionalBoundedInteger(
  value: string,
  minimum: number,
  maximum: number
): number | undefined | null {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : null;
}

export function groupPageRange(start: string, end: string): { start: number; end: number } | null {
  const first = optionalBoundedInteger(start, 0, MAX_GROUP_LIMIT);
  const last = optionalBoundedInteger(end, 0, MAX_GROUP_LIMIT);
  return first !== null &&
    first !== undefined &&
    last !== null &&
    last !== undefined &&
    last >= first &&
    last - first < MAX_GROUP_PAGE_SIZE
    ? { start: first, end: last }
    : null;
}

/** Seconds the broker keeps a concurrency override; blank means permanent. */
export const MAX_CONCURRENCY_TTL_SECONDS = 31_536_000;

export function optionalTtlSeconds(value: string): number | undefined | null {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= MAX_CONCURRENCY_TTL_SECONDS
    ? parsed
    : null;
}

export interface GroupInputs {
  groupId: string;
  maxJobs: string;
  maxCount: string;
  start: string;
  end: string;
  rateMax: string;
  duration: string;
  concurrency: string;
  concurrencyTtl: string;
}

export const DEFAULT_GROUP_INPUTS: GroupInputs = {
  groupId: 'default',
  maxJobs: '',
  maxCount: '100',
  start: '0',
  end: '24',
  rateMax: '100',
  duration: '60000',
  concurrency: '1',
  concurrencyTtl: '',
};

export function parseGroupInputs(raw: GroupInputs) {
  const id = validGroupId(raw.groupId);
  const thresholdValue = optionalBoundedInteger(raw.maxJobs, 0, MAX_GROUP_LIMIT);
  const maxCountValue = optionalBoundedInteger(raw.maxCount, 1, MAX_GROUP_LIMIT);
  const pageRange = groupPageRange(raw.start, raw.end);
  const rateMaxValue = positiveInteger(raw.rateMax);
  const durationValue = positiveInteger(raw.duration);
  const concurrencyValue = positiveInteger(raw.concurrency);
  const concurrencyTtlValue = optionalTtlSeconds(raw.concurrencyTtl);
  return {
    id,
    thresholdValue,
    maxCountValue,
    pageRange,
    readValid: Boolean(id && thresholdValue !== null && maxCountValue !== null && pageRange),
    rateMaxValue,
    durationValue,
    rateValid: rateMaxValue !== null && durationValue !== null,
    concurrencyValue,
    concurrencyTtlValue,
    concurrencyValid: concurrencyValue !== null && concurrencyTtlValue !== null,
  };
}

export type ParsedGroupInputs = ReturnType<typeof parseGroupInputs>;

export function groupValidationErrors(parsed: ParsedGroupInputs): string[] {
  const errors: string[] = [];
  if (!parsed.id) errors.push('Group ID must contain 1–256 characters and no NUL.');
  if (parsed.thresholdValue === null || parsed.maxCountValue === null) {
    errors.push(
      'TTL maxJobs must be an integer from 0 to 1000000 and Groups maxCount must be from 1 to 1000000.'
    );
  }
  if (!parsed.pageRange) {
    errors.push(
      'Group job range must be an inclusive page of 1–100 jobs with whole indexes from 0 to 1000000.'
    );
  }
  if (!parsed.rateValid) errors.push('Rate max and duration must be positive whole numbers.');
  if (parsed.concurrencyValue === null) errors.push('Concurrency must be a positive whole number.');
  if (parsed.concurrencyTtlValue === null) {
    errors.push(
      `Concurrency TTL must be blank (permanent) or a positive number of seconds up to ${MAX_CONCURRENCY_TTL_SECONDS}.`
    );
  }
  return errors;
}
