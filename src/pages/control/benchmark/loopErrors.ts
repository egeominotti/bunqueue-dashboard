import { BqError } from '@/lib/bq';
import { errMsg } from './engine';
import type { BenchmarkStats } from './runtimeState';

export const RATE_LIMIT_STOP_MESSAGE =
  'The server answered HTTP 429 (rate limit), so the benchmark stopped instead of flooding it: every further request would also be refused, and the dashboard shares the same limit. Use fewer producers or workers, larger batches, or raise RATE_LIMIT_MAX_REQUESTS on the server.';

export function isRateLimitError(error: unknown): boolean {
  return error instanceof BqError && error.status === 429;
}

/**
 * Record a producer or worker failure. A rate-limited request stops the run:
 * Bunqueue refuses every request from this client until the window resets, so
 * retrying would only multiply refusals and starve the dashboard's own polling.
 */
export function recordLoopError(stats: BenchmarkStats, error: unknown, stop: () => void): void {
  if (isRateLimitError(error)) {
    stats.error = RATE_LIMIT_STOP_MESSAGE;
    stop();
    return;
  }
  stats.error ??= errMsg(error);
}
