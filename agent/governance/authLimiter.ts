/**
 * Brute-force guard for bearer tokens (`AGENT_TOKEN`, `BUNQUEUE_TOKEN`). Each
 * client address may fail authentication `maxFailures` times per window; the
 * next failure locks it out for `lockoutMs`. A locked client is refused with
 * 429 before its token is even compared, so the lockout cannot be used to
 * learn whether a guess was right.
 */

export const DEFAULT_AUTH_MAX_FAILURES = 10;
export const DEFAULT_AUTH_LOCKOUT_SECONDS = 300;
const FAILURE_WINDOW_MS = 60_000;
const MAX_TRACKED_CLIENTS = 10_000;

export interface AuthLimiterOptions {
  /** Failed attempts allowed per client in one minute; `0` turns the guard off. */
  maxFailures?: number;
  lockoutMs?: number;
  now?: () => number;
}

export interface AuthLimitStatus {
  locked: boolean;
  /** Whole seconds until the lockout ends (0 when not locked). */
  retryAfterSeconds: number;
}

interface ClientState {
  windowStart: number;
  failures: number;
  lockedUntil: number;
}

export interface AuthLimiterStats {
  failures: number;
  lockouts: number;
  lockedClients: number;
}

export class AuthLimiter {
  readonly maxFailures: number;
  readonly lockoutMs: number;
  private readonly now: () => number;
  private readonly clients = new Map<string, ClientState>();
  private failureCount = 0;
  private lockoutCount = 0;

  constructor(options: AuthLimiterOptions = {}) {
    this.maxFailures = Math.max(0, Math.floor(options.maxFailures ?? DEFAULT_AUTH_MAX_FAILURES));
    this.lockoutMs = Math.max(1000, options.lockoutMs ?? DEFAULT_AUTH_LOCKOUT_SECONDS * 1000);
    this.now = options.now ?? Date.now;
  }

  get enabled(): boolean {
    return this.maxFailures > 0;
  }

  /** Call before checking a token. */
  check(client: string): AuthLimitStatus {
    const state = this.clients.get(client);
    const remaining = state ? state.lockedUntil - this.now() : 0;
    if (!this.enabled || remaining <= 0) return { locked: false, retryAfterSeconds: 0 };
    return { locked: true, retryAfterSeconds: Math.ceil(remaining / 1000) };
  }

  /** Call after a wrong or missing token. */
  fail(client: string): void {
    this.failureCount += 1;
    if (!this.enabled) return;
    const now = this.now();
    let state = this.clients.get(client);
    if (!state || now - state.windowStart >= FAILURE_WINDOW_MS) {
      state = { windowStart: now, failures: 0, lockedUntil: state?.lockedUntil ?? 0 };
    }
    state.failures += 1;
    if (state.failures >= this.maxFailures) {
      state.lockedUntil = now + this.lockoutMs;
      state.failures = 0;
      state.windowStart = now;
      this.lockoutCount += 1;
    }
    this.track(client, state);
  }

  /** Call after a correct token: the client starts from a clean slate. */
  succeed(client: string): void {
    this.clients.delete(client);
  }

  stats(): AuthLimiterStats {
    const now = this.now();
    let lockedClients = 0;
    for (const state of this.clients.values()) if (state.lockedUntil > now) lockedClients += 1;
    return { failures: this.failureCount, lockouts: this.lockoutCount, lockedClients };
  }

  private track(client: string, state: ClientState): void {
    // Re-insert so Map order is least recently failed first, then cap memory.
    this.clients.delete(client);
    this.clients.set(client, state);
    if (this.clients.size <= MAX_TRACKED_CLIENTS) return;
    const now = this.now();
    for (const [key, value] of this.clients) {
      if (this.clients.size <= MAX_TRACKED_CLIENTS) return;
      if (value.lockedUntil <= now) this.clients.delete(key);
    }
    // Every tracked client is locked: forget the oldest rather than grow without bound.
    for (const key of this.clients.keys()) {
      if (this.clients.size <= MAX_TRACKED_CLIENTS) return;
      this.clients.delete(key);
    }
  }
}

export function tooManyAttemptsBody(retryAfterSeconds: number): { ok: false; error: string } {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return {
    ok: false,
    error: `Too many failed sign-in attempts from this address. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
  };
}
