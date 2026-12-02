import type { DiscoveryRow } from './model';

const MAX_DATE_MS = 8.64e15;

export interface FailureGroup {
  signature: string;
  message: string;
  firstStackLine: string;
  count: number;
  exampleIds: string[];
  queues: string[];
  profiles: string[];
  lastObservedAt?: number;
  examples: DiscoveryRow[];
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function validTimestamp(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_DATE_MS
    ? value
    : undefined;
}

function lastFailedTimelineTimestamp(timeline: unknown): number | undefined {
  if (!Array.isArray(timeline)) return undefined;
  for (let index = timeline.length - 1; index >= 0; index--) {
    const entry = timeline[index] as { state?: unknown; timestamp?: unknown } | null;
    if (entry?.state === 'failed') {
      const ts = validTimestamp(entry.timestamp);
      if (ts !== undefined) return ts;
    }
  }
  return undefined;
}

export function normalizeFailure(text: string): string {
  return text
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu, '<uuid>')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function groupFailures(rows: readonly DiscoveryRow[]): FailureGroup[] {
  const buckets = new Map<
    string,
    { group: FailureGroup; queues: Set<string>; profiles: Set<string> }
  >();
  for (const row of rows) {
    const message = normalizeFailure(
      nonEmptyString(row.dlq?.error) ??
        nonEmptyString(row.job.failedReason) ??
        nonEmptyString(row.dlq?.reason) ??
        'Failure text unavailable'
    );
    const firstFrame =
      Array.isArray(row.job.stacktrace) && typeof row.job.stacktrace[0] === 'string'
        ? row.job.stacktrace[0]
        : '';
    const firstStackLine = normalizeFailure(firstFrame.split(/\r?\n/u)[0] ?? '');
    const signature = JSON.stringify([message, firstStackLine]);
    let bucket = buckets.get(signature);
    if (!bucket) {
      bucket = {
        group: {
          signature,
          message,
          firstStackLine,
          count: 0,
          exampleIds: [],
          queues: [],
          profiles: [],
          examples: [],
        },
        queues: new Set(),
        profiles: new Set(),
      };
      buckets.set(signature, bucket);
    }
    const { group, queues, profiles } = bucket;
    group.count++;
    if (!queues.has(row.queue)) {
      queues.add(row.queue);
      group.queues.push(row.queue);
    }
    if (!profiles.has(row.source.name)) {
      profiles.add(row.source.name);
      group.profiles.push(row.source.name);
    }
    if (group.examples.length < 5) {
      group.examples.push(row);
      group.exampleIds.push(row.job.id);
    }
    const attempts = Array.isArray(row.dlq?.attempts) ? row.dlq.attempts : undefined;
    const lastAttempt = attempts && attempts.length > 0 ? attempts[attempts.length - 1] : undefined;
    const time =
      validTimestamp(lastAttempt?.failedAt) ??
      validTimestamp(row.dlq?.enteredAt) ??
      validTimestamp(row.job.completedAt) ??
      lastFailedTimelineTimestamp(row.job.timeline);
    if (time !== undefined) {
      group.lastObservedAt = Math.max(group.lastObservedAt ?? time, time);
    }
  }
  return [...buckets.values()]
    .map((bucket) => bucket.group)
    .sort((a, b) => b.count - a.count || a.signature.localeCompare(b.signature));
}
