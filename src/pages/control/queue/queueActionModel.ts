export type RunAction = (
  label: string,
  fn: () => Promise<unknown>,
  confirmMsg?: string,
  onSuccess?: () => void
) => void;

export function cleanArgs(
  graceRaw: string,
  limitRaw: string
): { grace: number; limit: number; valid: boolean } {
  const grace = Number(graceRaw);
  const limit = Number(limitRaw);
  const valid =
    graceRaw.trim() !== '' &&
    limitRaw.trim() !== '' &&
    Number.isSafeInteger(grace) &&
    Number.isSafeInteger(limit) &&
    grace >= 0 &&
    limit > 0;
  return { grace, limit, valid };
}

export function promoteCountArgs(raw: string): { count?: number; valid: boolean } {
  if (!raw.trim()) return { valid: true };
  const count = Number(raw);
  return Number.isSafeInteger(count) && count > 0 ? { count, valid: true } : { valid: false };
}

export function promoteConfirmation(queue: string, count?: number): string {
  return count === undefined
    ? `Promote every delayed job in "${queue}" and make it eligible to run now?`
    : `Promote up to ${count} delayed jobs in "${queue}" and make them eligible to run now?`;
}

/** `ttlRequired`: the "Expires after" mode — a blank TTL must not be sent as permanent. */
/** Window the rate-limit forms start with: a real value, not a look-alike placeholder. */
export const DEFAULT_RATE_WINDOW_MS = '60000';

export function rateLimitArgs(
  limitRaw: string,
  durationRaw: string,
  ttlRaw: string,
  ttlRequired = false
): { limit: number; duration: number; ttl?: number; valid: boolean } {
  const parseOptional = (raw: string): number | undefined | null => {
    if (!raw.trim()) return undefined;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  };
  const limit = parseOptional(limitRaw);
  const duration = parseOptional(durationRaw);
  const ttl = parseOptional(ttlRaw);
  return {
    limit: typeof limit === 'number' ? limit : 0,
    duration: typeof duration === 'number' ? duration : 0,
    ...(typeof ttl === 'number' ? { ttl } : {}),
    valid:
      typeof limit === 'number' &&
      typeof duration === 'number' &&
      ttl !== null &&
      (!ttlRequired || ttl !== undefined),
  };
}

export function isPositiveWhole(raw: string): boolean {
  if (!raw.trim()) return false;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0;
}

/** One year: Bunqueue accepts any positive seconds value, the UI keeps it to sane overrides. */
export const MAX_CONCURRENCY_TTL_SECONDS = 31_536_000;

/** `ttlRequired`: the "Expires after" mode; a blank TTL must not be sent as permanent. */
export function concurrencyArgs(
  raw: string,
  ttlRaw = '',
  ttlRequired = false
): { value: number; ttlSeconds?: number; valid: boolean } {
  const value = Number(raw);
  const ttl = ttlRaw.trim() ? Number(ttlRaw) : undefined;
  const ttlValid =
    ttl === undefined
      ? !ttlRequired
      : Number.isFinite(ttl) && ttl > 0 && ttl <= MAX_CONCURRENCY_TTL_SECONDS;
  return {
    value,
    ...(ttl !== undefined && ttlValid ? { ttlSeconds: ttl } : {}),
    valid: raw.trim() !== '' && Number.isSafeInteger(value) && value > 0 && ttlValid,
  };
}

export type CleanState = 'completed' | 'failed' | 'waiting';

export function cleanStateDescription(state: CleanState): string {
  if (state === 'completed') return 'completed jobs';
  if (state === 'failed') return 'failed jobs and their DLQ entries';
  return 'queued jobs (waiting, delayed, and prioritized)';
}
