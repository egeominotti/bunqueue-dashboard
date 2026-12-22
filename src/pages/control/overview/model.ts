import type { QueueSummaryFull } from '@/lib/bqTypes';
import type { OverviewResponse } from '@/lib/types';
import { type AttentionItem, findAttention } from './attention';

export interface LatencyBand {
  p50: number;
  p95: number;
  p99: number;
}

export interface QueueHealth {
  name: string;
  paused: boolean;
  counts: {
    waiting: number;
    prioritized: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  } | null;
}

export interface ClusterSummary {
  mode: 'postgres';
  namespace: string;
  brokerId: string;
  staleThresholdMs: number;
  online: number;
  stale: number;
  total: number;
}

export interface OverviewSnapshot {
  overview: {
    stats: {
      active: number;
      completed: number;
      delayed: number;
      dlq: number;
      totalPushed: number;
      totalPulled: number;
      uptime: number | null;
    };
    throughput: {
      pushPerSec: number;
      pullPerSec: number;
      completePerSec: number | null;
      failPerSec: number | null;
    };
    memory: {
      rss: number;
      heapUsed: number | null;
      heapTotal: number | null;
    };
    crons: { total: number };
    workers: { active: number | null; total: number | null };
    percentiles: {
      push: LatencyBand | null;
      pull: LatencyBand | null;
      ack: LatencyBand | null;
    };
    cluster: ClusterSummary | null;
  };
  queuesTotal: number;
  details: QueueHealth[];
  failedTotal: number;
  readyTotal: number;
  attention: AttentionItem[];
}

export const EMPTY_OVERVIEW: OverviewSnapshot = {
  overview: {
    stats: {
      active: 0,
      completed: 0,
      delayed: 0,
      dlq: 0,
      totalPushed: 0,
      totalPulled: 0,
      uptime: null,
    },
    throughput: { pushPerSec: 0, pullPerSec: 0, completePerSec: null, failPerSec: null },
    memory: { rss: 0, heapUsed: null, heapTotal: null },
    crons: { total: 0 },
    workers: { active: null, total: null },
    percentiles: { push: null, pull: null, ack: null },
    cluster: null,
  },
  queuesTotal: 0,
  details: [],
  failedTotal: 0,
  readyTotal: 0,
  attention: [],
};

/** Floor positive uptime ms to whole minutes so steady polls skip re-renders. */
export function floorUptimeMinutes(uptimeMs: number): number | null {
  return uptimeMs > 0 ? Math.floor(uptimeMs / 60_000) * 60_000 : null;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readBand(value: unknown): LatencyBand | null {
  if (!isJsonObject(value)) return null;
  const p50 = finiteOrNull(value.p50);
  const p95 = finiteOrNull(value.p95);
  const p99 = finiteOrNull(value.p99);
  if (p50 == null || p95 == null || p99 == null) return null;
  return { p50, p95, p99 };
}

function readClusterSummary(value: unknown): ClusterSummary | null {
  if (!isJsonObject(value) || value.mode !== 'postgres' || typeof value.brokerId !== 'string') {
    return null;
  }
  const nodes = Array.isArray(value.nodes) ? value.nodes : [];
  let online = 0;
  let stale = 0;
  for (const node of nodes) {
    if (!isJsonObject(node)) continue;
    if (node.status === 'stale') stale += 1;
    else if (node.status === 'online') online += 1;
  }
  return {
    mode: 'postgres',
    namespace: typeof value.namespace === 'string' && value.namespace ? value.namespace : 'default',
    brokerId: value.brokerId,
    staleThresholdMs: finiteOrNull(value.staleThresholdMs) ?? 30_000,
    online,
    stale,
    total: online + stale,
  };
}

/** Live work a queue holds: ready plus in-flight jobs, so busy queues are not hidden. */
function queueBusyness(q: QueueSummaryFull): number {
  return (q.counts?.waiting ?? 0) + (q.counts?.prioritized ?? 0) + (q.counts?.active ?? 0);
}

/** Project only fields rendered by OverviewPro so volatile fields stay out of poll cache. */
export function projectOverviewSnapshot(
  overview: OverviewResponse,
  summary: readonly QueueSummaryFull[]
): OverviewSnapshot {
  const details: QueueHealth[] = [...summary]
    .sort(
      (a, b) =>
        (b.counts?.failed ?? 0) - (a.counts?.failed ?? 0) ||
        queueBusyness(b) - queueBusyness(a) ||
        (b.counts?.completed ?? 0) - (a.counts?.completed ?? 0)
    )
    .slice(0, 6)
    .map((q) => ({
      name: q.name,
      paused: q.paused,
      counts: {
        waiting: q.counts.waiting,
        prioritized: q.counts.prioritized,
        active: q.counts.active,
        completed: q.counts.completed,
        failed: q.counts.failed,
        delayed: q.counts.delayed ?? 0,
      },
    }));
  const failedTotal = summary.reduce((a, q) => a + (q.counts?.failed ?? 0), 0);
  const readyTotal = summary.reduce(
    (total, q) => total + q.counts.waiting + q.counts.prioritized,
    0
  );
  const perc = isJsonObject(overview.latency?.percentiles) ? overview.latency.percentiles : null;
  return {
    overview: {
      stats: {
        active: overview.stats.active,
        completed: overview.stats.completed,
        delayed: finiteOrNull(overview.stats.delayed) ?? 0,
        dlq: overview.stats.dlq,
        totalPushed: overview.stats.totalPushed,
        totalPulled: overview.stats.totalPulled,
        uptime: floorUptimeMinutes(overview.stats.uptime),
      },
      throughput: {
        pushPerSec: overview.throughput.pushPerSec,
        pullPerSec: overview.throughput.pullPerSec,
        completePerSec: finiteOrNull(overview.throughput.completePerSec),
        failPerSec: finiteOrNull(overview.throughput.failPerSec),
      },
      memory: {
        rss: overview.memory.rss,
        heapUsed: finiteOrNull(overview.memory.heapUsed),
        heapTotal: finiteOrNull(overview.memory.heapTotal),
      },
      crons: { total: overview.crons.total },
      workers: {
        active: finiteOrNull(overview.workers?.active),
        total: finiteOrNull(overview.workers?.total),
      },
      percentiles: {
        push: readBand(perc?.push),
        pull: readBand(perc?.pull),
        ack: readBand(perc?.ack),
      },
      cluster: readClusterSummary(overview.cluster),
    },
    queuesTotal: summary.length,
    details,
    failedTotal,
    readyTotal,
    attention: findAttention(overview, summary),
  };
}

export const WAITING_AMBER_THRESHOLD = 100;
type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasFiniteNumbers(value: unknown, keys: readonly string[]): value is JsonObject {
  return (
    isJsonObject(value) &&
    keys.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]))
  );
}

export function assertRenderableOverview(value: unknown): void {
  if (
    !isJsonObject(value) ||
    !hasFiniteNumbers(value.stats, [
      'waiting',
      'active',
      'completed',
      'dlq',
      'totalPushed',
      'totalPulled',
      'uptime',
    ]) ||
    !hasFiniteNumbers(value.throughput, ['pushPerSec', 'pullPerSec']) ||
    !hasFiniteNumbers(value.memory, ['rss']) ||
    !hasFiniteNumbers(value.crons, ['total'])
  ) {
    throw new Error(
      'Malformed /dashboard response: required overview metrics are missing or non-numeric.'
    );
  }
}
