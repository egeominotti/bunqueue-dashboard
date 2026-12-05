import type { DiscoveryRow } from './model';

const MAX_DATE_MS = 8.64e15;

export interface FailureGroup {
  signature: string;
  message: string;
  firstStackLine: string;
  count: number;
  share: number;
  exampleIds: string[];
  queues: string[];
  profiles: string[];
  firstObservedAt?: number;
  lastObservedAt?: number;
  primaryReason?: string;
  attemptPattern?: string;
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

export function redactSecrets(text: string): string {
  return text
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/giu, 'Bearer [REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/gu, '<jwt>')
    .replace(/([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/giu, '$1[REDACTED]@')
    .replace(
      /\b((?:api[_-]?key|access[_-]?token|auth[_-]?token|secret|password|token)\s*[:=]\s*)([^\s,;'"&]+)/giu,
      '$1[REDACTED]'
    )
    .replace(/\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{12,}\b/gu, '[REDACTED]')
    .replace(/\b(?:ghp|gho|ghu|ghs|xoxb|xoxp)-[A-Za-z0-9-]{12,}\b/gu, '[REDACTED]');
}

export function normalizeFailure(text: string): string {
  return redactSecrets(text)
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu, '<uuid>')
    .replace(
      /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/gu,
      '<timestamp>'
    )
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/gu, '<ip>')
    .replace(/\b(?:req|evt|job|trace|ord|inv|txn)_[A-Za-z0-9_-]{4,}\b/giu, '<id>')
    .replace(/\b[0-9a-f]{16,}\b/giu, '<hex>')
    .replace(/\b\d{5,}\b/gu, '<num>')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function groupFailures(rows: readonly DiscoveryRow[]): FailureGroup[] {
  const totalRows = rows.length;
  const buckets = new Map<
    string,
    {
      group: FailureGroup;
      queues: Set<string>;
      profiles: Set<string>;
      reasons: Map<string, number>;
      attempts: Map<string, number>;
    }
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
          share: 0,
          exampleIds: [],
          queues: [],
          profiles: [],
          examples: [],
        },
        queues: new Set(),
        profiles: new Set(),
        reasons: new Map(),
        attempts: new Map(),
      };
      buckets.set(signature, bucket);
    }
    const { group, queues, profiles, reasons, attempts } = bucket;
    group.count++;
    if (!queues.has(row.queue)) {
      queues.add(row.queue);
      group.queues.push(row.queue);
    }
    if (!profiles.has(row.source.name)) {
      profiles.add(row.source.name);
      group.profiles.push(row.source.name);
    }
    const reason = nonEmptyString(row.dlq?.reason);
    if (reason) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    const att = row.job.attempts;
    const maxAtt = row.job.maxAttempts;
    if (typeof att === 'number' && typeof maxAtt === 'number' && maxAtt > 0) {
      const pattern = `${att}/${maxAtt}`;
      attempts.set(pattern, (attempts.get(pattern) ?? 0) + 1);
    }
    if (group.examples.length < 5) {
      group.examples.push(row);
      group.exampleIds.push(row.job.id);
    }
    const dlqAttempts = Array.isArray(row.dlq?.attempts) ? row.dlq.attempts : undefined;
    const lastAttempt =
      dlqAttempts && dlqAttempts.length > 0 ? dlqAttempts[dlqAttempts.length - 1] : undefined;
    const time =
      validTimestamp(lastAttempt?.failedAt) ??
      validTimestamp(row.dlq?.enteredAt) ??
      validTimestamp(row.job.completedAt) ??
      lastFailedTimelineTimestamp(row.job.timeline);
    if (time !== undefined) {
      group.firstObservedAt = Math.min(group.firstObservedAt ?? time, time);
      group.lastObservedAt = Math.max(group.lastObservedAt ?? time, time);
    }
  }
  const topKey = (counts: Map<string, number>): string | undefined => {
    let best: string | undefined;
    let max = 0;
    for (const [k, n] of counts) {
      if (n > max) {
        max = n;
        best = k;
      }
    }
    return best;
  };
  return [...buckets.values()]
    .map(({ group, reasons, attempts }) => {
      group.share = totalRows > 0 ? Math.round((group.count / totalRows) * 1000) / 10 : 0;
      const primaryReason = topKey(reasons);
      const attemptPattern = topKey(attempts);
      if (primaryReason) group.primaryReason = primaryReason;
      if (attemptPattern) group.attemptPattern = attemptPattern;
      return group;
    })
    .sort((a, b) => b.count - a.count || a.signature.localeCompare(b.signature));
}
