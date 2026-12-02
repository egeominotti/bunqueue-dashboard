import type { QueueSummaryFull } from '@/lib/bqTypes';
import type { OverviewResponse } from '@/lib/types';

export interface QueueHealth {
  name: string;
  paused: boolean;
  counts: {
    waiting: number;
    prioritized: number;
    active: number;
    completed: number;
    failed: number;
  } | null;
}

export const EMPTY_OVERVIEW = {
  overview: {
    stats: {
      active: 0,
      completed: 0,
      dlq: 0,
      totalPushed: 0,
      totalPulled: 0,
      uptime: null as number | null,
    },
    throughput: { pushPerSec: 0, pullPerSec: 0 },
    memory: { rss: 0 },
    crons: { total: 0 },
  },
  queuesTotal: 0,
  details: [] as QueueHealth[],
  failedTotal: 0,
  readyTotal: 0,
};

/** Floor positive uptime ms to whole minutes so steady polls skip re-renders. */
export function floorUptimeMinutes(uptimeMs: number): number | null {
  return uptimeMs > 0 ? Math.floor(uptimeMs / 60_000) * 60_000 : null;
}

/** Project only fields rendered by OverviewPro so volatile fields stay out of poll cache. */
export function projectOverviewSnapshot(
  overview: OverviewResponse,
  summary: readonly QueueSummaryFull[]
) {
  const details: QueueHealth[] = [...summary]
    .sort(
      (a, b) =>
        (b.counts?.failed ?? 0) - (a.counts?.failed ?? 0) ||
        (b.counts?.waiting ?? 0) +
          (b.counts?.prioritized ?? 0) -
          ((a.counts?.waiting ?? 0) + (a.counts?.prioritized ?? 0))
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
      },
    }));
  const failedTotal = summary.reduce((a, q) => a + (q.counts?.failed ?? 0), 0);
  const readyTotal = summary.reduce(
    (total, q) => total + q.counts.waiting + q.counts.prioritized,
    0
  );
  return {
    overview: {
      stats: {
        active: overview.stats.active,
        completed: overview.stats.completed,
        dlq: overview.stats.dlq,
        totalPushed: overview.stats.totalPushed,
        totalPulled: overview.stats.totalPulled,
        uptime: floorUptimeMinutes(overview.stats.uptime),
      },
      throughput: {
        pushPerSec: overview.throughput.pushPerSec,
        pullPerSec: overview.throughput.pullPerSec,
      },
      memory: { rss: overview.memory.rss },
      crons: { total: overview.crons.total },
    },
    queuesTotal: summary.length,
    details,
    failedTotal,
    readyTotal,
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
