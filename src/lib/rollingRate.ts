/**
 * Bounded O(1) rolling-window event rate counter backed by fixed circular
 * buckets. Replaces unbounded per-event timestamp arrays so high-throughput
 * SSE bursts use constant memory and constant work per tick.
 */
export class RollingRateCounter {
  private readonly buckets: Uint32Array;
  private readonly bucketMs: number;
  private readonly windowSeconds: number;
  private lastBucket = 0;
  private total = 0;

  constructor(windowMs = 5000, bucketMs = 100) {
    const count = Math.max(1, Math.ceil(windowMs / bucketMs));
    this.buckets = new Uint32Array(count);
    this.bucketMs = bucketMs;
    this.windowSeconds = (count * bucketMs) / 1000;
  }

  private advance(nowMs: number): number {
    const current = Math.floor(nowMs / this.bucketMs);
    if (this.total === 0) {
      this.lastBucket = current;
      return current;
    }
    const delta = current - this.lastBucket;
    if (delta < 0) {
      // Defensive guard against a non-monotonic fallback clock.
      this.reset();
      this.lastBucket = current;
      return current;
    }
    const len = this.buckets.length;
    if (delta >= len) {
      this.buckets.fill(0);
      this.total = 0;
    } else {
      for (let step = 1; step <= delta; step++) {
        const slot = (this.lastBucket + step) % len;
        this.total -= this.buckets[slot];
        this.buckets[slot] = 0;
      }
    }
    this.lastBucket = current;
    return current;
  }

  record(nowMs: number, count = 1): void {
    const current = this.advance(nowMs);
    const slot = ((current % this.buckets.length) + this.buckets.length) % this.buckets.length;
    this.buckets[slot] += count;
    this.total += count;
  }

  rate(nowMs: number): number {
    this.advance(nowMs);
    return this.total / this.windowSeconds;
  }

  isActive(): boolean {
    return this.total > 0;
  }

  reset(): void {
    this.buckets.fill(0);
    this.total = 0;
    this.lastBucket = 0;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown, maxChars: number): string | undefined {
  return typeof value === 'string' && value.length <= maxChars ? value : undefined;
}

function optionalFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function validTimestamp(value: unknown, fallback: number): number {
  const timestamp = optionalFiniteNumber(value);
  if (timestamp !== undefined && Math.abs(timestamp) <= 8.64e15) return timestamp;
  return Number.isFinite(fallback) && Math.abs(fallback) <= 8.64e15 ? fallback : 0;
}

/** Normalize the untrusted JSON carried by a job SSE frame. */
export function activityPayload(data: unknown): {
  queue?: string;
  jobId?: string;
  name?: string;
  timestamp: number;
  error?: string;
  progress?: number;
} {
  const record = isRecord(data) ? data : {};
  const wallNow = Date.now();
  return {
    queue: optionalString(record.queue, 256),
    jobId: optionalString(record.jobId, 1024),
    name: optionalString(record.name, 512),
    timestamp: validTimestamp(record.timestamp, wallNow),
    error: optionalString(record.error, 4096),
    progress: optionalFiniteNumber(record.progress),
  };
}

export function statusFromEvent(event: string): string {
  const suffix = event.includes(':') ? event.split(':')[1] : event;
  switch (suffix) {
    case 'pushed':
    case 'added':
      return 'waiting';
    case 'pulled':
    case 'progress': // colours the row as running; not counted as a new activation
      return 'active';
    default:
      return suffix;
  }
}
