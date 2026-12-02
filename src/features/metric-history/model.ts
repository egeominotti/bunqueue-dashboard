import type { QueueMetricsSnapshot } from '@/features/queue-operations/application/QueueOperationsRepository';

export type MetricType = 'completed' | 'failed';
export type HistoryWindow = '1h' | '24h' | '7d';
export const METRIC_TYPES: readonly MetricType[] = ['completed', 'failed'];
export const HISTORY_WINDOWS: readonly HistoryWindow[] = ['1h', '24h', '7d'];
const MINUTE = 60_000;
const MAX_SERVER_CLOCK_SKEW_MS = 2 * MINUTE;

export interface HistoryRead {
  completed?: QueueMetricsSnapshot;
  failed?: QueueMetricsSnapshot;
  errors: Partial<Record<MetricType, string>>;
}

export interface MetricCell {
  timestamp: number;
  completed: number | null;
  failed: number | null;
}

export interface MetricCoverage {
  status: 'available' | 'empty' | 'unretained' | 'outside-window' | 'unavailable';
  total: number | null;
  knownMinutes: number;
  availableBuckets: number;
  returnedBuckets: number;
  lifetimeTotal: number | null;
  latestEvent: number | null;
  from: number | null;
  to: number | null;
  error?: string;
}

export interface HistoryView {
  start: number;
  end: number;
  cells: MetricCell[];
  series: Record<MetricType, MetricCoverage>;
}

export function windowMinutes(window: HistoryWindow): number {
  return { '1h': 60, '24h': 1440, '7d': 10080 }[window];
}

/** Native buckets are newest-first; each metric owns its own event anchor. */
export function metricBuckets(snapshot: QueueMetricsSnapshot) {
  const anchor = Math.floor(snapshot.meta.prevTS / MINUTE) * MINUTE;
  return snapshot.data.map((value, index) => ({ timestamp: anchor - index * MINUTE, value }));
}

/** Null cells are unknown time, including idle tails after the latest event. */
export function metricWindow(read: HistoryRead, window: HistoryWindow, now: number): HistoryView {
  const minutes = windowMinutes(window);
  const localEnd = Math.floor(now / MINUTE) * MINUTE;
  let end = localEnd;
  // Tolerate modest server-ahead clock skew so the newest minute bucket is not
  // silently dropped and misreported as outside the requested window.
  for (const type of METRIC_TYPES) {
    const snapshot = read[type];
    if (!snapshot || snapshot.data.length === 0 || !Number.isFinite(snapshot.meta.prevTS)) continue;
    const anchor = Math.floor(snapshot.meta.prevTS / MINUTE) * MINUTE;
    if (anchor > end && anchor - localEnd <= MAX_SERVER_CLOCK_SKEW_MS) end = anchor;
  }
  const start = end - (minutes - 1) * MINUTE;
  const cells = Array.from({ length: minutes }, (_, index): MetricCell => ({
    timestamp: start + index * MINUTE,
    completed: null,
    failed: null,
  }));
  const coverage = (type: MetricType): MetricCoverage => {
    const snapshot = read[type];
    const result: MetricCoverage = {
      status: 'unavailable',
      total: null,
      knownMinutes: 0,
      availableBuckets: 0,
      returnedBuckets: 0,
      lifetimeTotal: null,
      latestEvent: null,
      from: null,
      to: null,
      error: read.errors[type],
    };
    if (!snapshot) return result;
    result.total = 0;
    result.availableBuckets = snapshot.count;
    result.returnedBuckets = snapshot.data.length;
    result.lifetimeTotal = snapshot.meta.count;
    result.latestEvent = snapshot.meta.prevTS || null;
    for (const bucket of metricBuckets(snapshot)) {
      if (bucket.timestamp < start || bucket.timestamp > end) continue;
      cells[(bucket.timestamp - start) / MINUTE][type] = bucket.value;
      result.total += bucket.value;
      result.knownMinutes += 1;
      result.from =
        result.from === null ? bucket.timestamp : Math.min(result.from, bucket.timestamp);
      result.to = result.to === null ? bucket.timestamp : Math.max(result.to, bucket.timestamp);
    }
    result.status = result.knownMinutes
      ? 'available'
      : snapshot.data.length
        ? 'outside-window'
        : snapshot.meta.count
          ? 'unretained'
          : 'empty';
    return result;
  };
  return {
    start,
    end,
    cells,
    series: { completed: coverage('completed'), failed: coverage('failed') },
  };
}

function downsampleMax(
  cells: readonly MetricCell[],
  key: MetricType,
  columns: number
): Array<number | null> {
  const count = cells.length;
  const binned: Array<number | null> = new Array(columns);
  for (let col = 0; col < columns; col += 1) {
    const from = Math.floor((col * count) / columns);
    const to = Math.max(from + 1, Math.floor(((col + 1) * count) / columns));
    let peak: number | null = null;
    for (let idx = from; idx < to; idx += 1) {
      const value = cells[idx]?.[key] ?? null;
      if (value !== null && (peak === null || value > peak)) peak = value;
    }
    binned[col] = peak;
  }
  return binned;
}

function encodeRunPath(values: readonly (number | null)[], maximum: number): string {
  const columns = values.length;
  if (columns === 0) return '';
  const step = 1000 / columns;
  const parts: string[] = [];
  let col = 0;
  while (col < columns) {
    const value = values[col];
    if (value === null) {
      col += 1;
      continue;
    }
    let end = col + 1;
    while (end < columns && values[end] === value) end += 1;
    const x = (col * step).toFixed(2);
    const y = (100 - (value / maximum) * 95).toFixed(2);
    const width = ((end - col) * step).toFixed(2);
    parts.push(`M${x},${y}h${width}`);
    col = end;
  }
  return parts.join(' ');
}

/** Downsample (preserving bin maxima) and run-length merge SVG timeline paths. */
export function buildTimelinePaths(
  cells: readonly MetricCell[],
  maxColumns = 1000
): { completed: string; failed: string } {
  if (cells.length === 0) return { completed: '', failed: '' };
  const columns = Math.min(cells.length, Math.max(1, maxColumns));
  const completed = downsampleMax(cells, 'completed', columns);
  const failed = downsampleMax(cells, 'failed', columns);
  let maximum = 1;
  for (let index = 0; index < columns; index += 1) {
    const c = completed[index];
    const f = failed[index];
    if (c !== null && c > maximum) maximum = c;
    if (f !== null && f > maximum) maximum = f;
  }
  return {
    completed: encodeRunPath(completed, maximum),
    failed: encodeRunPath(failed, maximum),
  };
}
