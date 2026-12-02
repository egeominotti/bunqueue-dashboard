export const MAX_DELAY_MS = 365 * 24 * 60 * 60 * 1000;
export const MAX_GROUP_PRIORITY = 2_097_151;

export type JobNumberKind = 'delay' | 'progress' | 'priority';

export function parseJobActionNumber(
  raw: string,
  kind: JobNumberKind,
  grouped = false
): { ok: true; value: number } | { ok: false; msg: string } {
  if (!raw.trim()) return { ok: false, msg: 'A value is required' };
  const value = Number(raw);
  if (!Number.isFinite(value)) return { ok: false, msg: 'Value must be a finite number' };
  if (kind === 'progress') {
    return value >= 0 && value <= 100
      ? { ok: true, value }
      : { ok: false, msg: 'Progress must be between 0 and 100' };
  }
  if (!Number.isSafeInteger(value)) {
    return { ok: false, msg: 'Value must be a whole, safe integer' };
  }
  if (kind === 'priority') {
    const min = grouped ? 0 : -1_000_000;
    const max = grouped ? MAX_GROUP_PRIORITY : 1_000_000;
    return value >= min && value <= max
      ? { ok: true, value }
      : {
          ok: false,
          msg: `${grouped ? 'Group priority' : 'Priority'} must be between ${min} and ${max}`,
        };
  }
  return value >= 0 && value <= MAX_DELAY_MS
    ? { ok: true, value }
    : { ok: false, msg: `Delay must be between 0 and ${MAX_DELAY_MS} ms` };
}

export function parseFailureStack(
  text: string
): { ok: true; stack?: string[] } | { ok: false; msg: string } {
  const stack = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (stack.length > 100) return { ok: false, msg: 'Stack trace is limited to 100 frames' };
  if (stack.some((line) => line.length > 16_384)) {
    return { ok: false, msg: 'Each stack frame must be 16384 characters or fewer' };
  }
  if (stack.reduce((total, line) => total + line.length, 0) > 256 * 1024) {
    return { ok: false, msg: 'Stack trace must be 256 KB or smaller' };
  }
  return { ok: true, ...(stack.length ? { stack } : {}) };
}
