import type { AlertRule, Operator } from '@/components/dashboard/stores/alertsStore';
import type {
  AlertOverview,
  AlertQueueClient,
  AlertQueueRow,
  AlertSummaryRow,
} from './alertEngineTransport';
import { serverInfoApi } from './bq/serverApi';

export interface Breach {
  ruleId: string;
  ruleName: string;
  metricLabel: string;
  operator: Operator;
  threshold: number;
  value: number;
  queue: string;
  at: number;
}

export interface AlertMetricContext {
  summary: AlertSummaryRow[] | null;
  queues: AlertQueueRow[] | null;
  overview: AlertOverview | null;
}

const MAX_ALERT_QUEUES = 10_500;
const QUEUE_PAGE_SIZE = 500;
const MAX_QUEUE_PAGES = 21;
const alertCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function sameBreaches(a: readonly Breach[], b: readonly Breach[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.ruleId !== y.ruleId ||
      x.ruleName !== y.ruleName ||
      x.metricLabel !== y.metricLabel ||
      x.operator !== y.operator ||
      x.threshold !== y.threshold ||
      x.value !== y.value ||
      x.queue !== y.queue ||
      x.at !== y.at
    ) {
      return false;
    }
  }
  return true;
}

export function compareAlertMetric(value: number, op: Operator, threshold: number): boolean {
  if (op === '>=') return value >= threshold;
  if (op === '>') return value > threshold;
  if (op === '<=') return value <= threshold;
  if (op === '<') return value < threshold;
  return false;
}

export function parseAlertQueueSummary(value: unknown): AlertSummaryRow[] | null {
  if (!Array.isArray(value) || value.length > MAX_ALERT_QUEUES) return null;
  const names = new Set<string>();
  const rows: AlertSummaryRow[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
    const row = candidate as Record<string, unknown>;
    const counts = row.counts;
    if (
      typeof row.name !== 'string' ||
      !row.name ||
      row.name.length > 256 ||
      !/^[a-zA-Z0-9_\-.:]+$/.test(row.name) ||
      names.has(row.name) ||
      typeof row.paused !== 'boolean' ||
      !counts ||
      typeof counts !== 'object' ||
      Array.isArray(counts)
    )
      return null;
    const values = counts as Record<string, unknown>;
    if (
      !['waiting', 'prioritized', 'active', 'completed', 'failed', 'delayed'].every((key) =>
        alertCount(values[key])
      )
    ) {
      return null;
    }
    names.add(row.name);
    rows.push(candidate as AlertSummaryRow);
  }
  return rows;
}

export function parseAlertOverview(value: unknown): AlertOverview | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const root = value as Record<string, unknown>;
  if (
    root.ok !== true ||
    !root.latency ||
    typeof root.latency !== 'object' ||
    Array.isArray(root.latency)
  ) {
    return null;
  }
  const percentiles = (root.latency as Record<string, unknown>).percentiles;
  if (!percentiles || typeof percentiles !== 'object' || Array.isArray(percentiles)) return null;
  for (const operation of Object.values(percentiles)) {
    const p99 = (operation as { p99?: unknown } | null)?.p99;
    if (
      !operation ||
      typeof operation !== 'object' ||
      Array.isArray(operation) ||
      typeof p99 !== 'number' ||
      !Number.isFinite(p99) ||
      p99 < 0
    ) {
      return null;
    }
  }
  return value as AlertOverview;
}

const pct = (completed: number, failed: number): number | null => {
  const total = completed + failed;
  return total > 0 ? (failed / total) * 100 : null;
};

// Bunqueue 2.9 reports runnable jobs with priority > 0 as `prioritized`, not
// `waiting`; both are ready backlog (OverviewPro sums them the same way).
const ready = (row: AlertSummaryRow): number => row.counts.waiting + row.counts.prioritized;

export interface AlertMetricIndex {
  summaryByQueue: Map<string, AlertSummaryRow> | null;
  queuesByQueue: Map<string, AlertQueueRow> | null;
  totalWaiting: number | null;
  totalFailed: number | null;
  totalCompleted: number | null;
  totalDlq: number | null;
  maxP99: number | null;
}

export function createAlertMetricIndex(ctx: AlertMetricContext): AlertMetricIndex {
  let summaryByQueue: Map<string, AlertSummaryRow> | null = null;
  let totalWaiting: number | null = null;
  let totalFailed: number | null = null;
  let totalCompleted: number | null = null;
  if (ctx.summary) {
    summaryByQueue = new Map();
    totalWaiting = 0;
    totalFailed = 0;
    totalCompleted = 0;
    for (const row of ctx.summary) {
      summaryByQueue.set(row.name, row);
      totalWaiting += ready(row);
      totalFailed += row.counts.failed;
      totalCompleted += row.counts.completed;
    }
  }
  let queuesByQueue: Map<string, AlertQueueRow> | null = null;
  let totalDlq: number | null = null;
  if (ctx.queues) {
    queuesByQueue = new Map();
    totalDlq = 0;
    for (const row of ctx.queues) {
      queuesByQueue.set(row.name, row);
      totalDlq += row.dlq ?? 0;
    }
  }
  let maxP99: number | null = null;
  const percentiles = ctx.overview?.latency?.percentiles;
  if (percentiles) {
    for (const item of Object.values(percentiles)) {
      if (Number.isFinite(item.p99) && (maxP99 === null || item.p99 > maxP99)) maxP99 = item.p99;
    }
  }
  return {
    summaryByQueue,
    queuesByQueue,
    totalWaiting,
    totalFailed,
    totalCompleted,
    totalDlq,
    maxP99,
  };
}

export function alertMetricValue(
  rule: AlertRule,
  ctx: AlertMetricContext | AlertMetricIndex
): number | null {
  const index = 'summaryByQueue' in ctx ? ctx : createAlertMetricIndex(ctx);
  const queue = rule.queue.trim();
  if (rule.metric === 'waiting' || rule.metric === 'failed') {
    if (!index.summaryByQueue) return null;
    if (queue) {
      const row = index.summaryByQueue.get(queue);
      if (!row) return null;
      return rule.metric === 'waiting' ? ready(row) : row.counts.failed;
    }
    return rule.metric === 'waiting' ? index.totalWaiting : index.totalFailed;
  }
  if (rule.metric === 'dlq') {
    if (!index.queuesByQueue) return null;
    if (queue) return index.queuesByQueue.get(queue)?.dlq ?? null;
    return index.totalDlq;
  }
  if (rule.metric === 'error_rate') {
    if (!index.summaryByQueue) return null;
    if (queue) {
      const row = index.summaryByQueue.get(queue);
      return row ? pct(row.counts.completed, row.counts.failed) : null;
    }
    return pct(index.totalCompleted ?? 0, index.totalFailed ?? 0);
  }
  return index.maxP99;
}

function parseQueuePage(value: unknown, offset: number, expectedTotal: number | null) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const page = value as Record<string, unknown>;
  if (
    page.ok !== true ||
    !Array.isArray(page.queues) ||
    !Number.isSafeInteger(page.total) ||
    (page.total as number) < 0 ||
    (page.total as number) > MAX_ALERT_QUEUES ||
    (expectedTotal !== null && page.total !== expectedTotal)
  )
    return null;
  if (page.offset !== offset || page.limit !== QUEUE_PAGE_SIZE) return null;
  const total = page.total as number;
  if (page.queues.length !== Math.min(QUEUE_PAGE_SIZE, total - offset)) return null;
  const queues: AlertQueueRow[] = [];
  for (const candidate of page.queues) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
    const row = candidate as Record<string, unknown>;
    if (
      typeof row.name !== 'string' ||
      !row.name ||
      row.name.length > 256 ||
      !/^[a-zA-Z0-9_\-.:]+$/.test(row.name) ||
      !alertCount(row.dlq)
    )
      return null;
    queues.push(candidate as AlertQueueRow);
  }
  return { queues, total };
}

export async function allQueues(
  client: AlertQueueClient = serverInfoApi
): Promise<AlertQueueRow[] | null> {
  try {
    const rows: AlertQueueRow[] = [];
    const names = new Set<string>();
    let total: number | null = null;
    for (let page = 0; page < MAX_QUEUE_PAGES; page++) {
      const parsed = parseQueuePage(
        await client.queues(QUEUE_PAGE_SIZE, rows.length),
        rows.length,
        total
      );
      if (!parsed) return null;
      total ??= parsed.total;
      for (const row of parsed.queues) {
        if (names.has(row.name)) return null;
        names.add(row.name);
        rows.push(row);
      }
      if (rows.length === total) return rows;
    }
    return null;
  } catch {
    return null;
  }
}
