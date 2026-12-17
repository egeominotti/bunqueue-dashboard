import { Card, CardHeader } from '@/components/ui/Card';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { bq } from '@/lib/bq';
import type { StorageStatusFlat } from '@/lib/bqTypes';
import {
  errorRate,
  formatBytes,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUptime,
} from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import { assertRenderableOverview, floorUptimeMinutes } from './overview/model';

// Defensive fallback for the render after a successful, validated poll. Initial
// failures return an ErrorState above rather than presenting these zeroes as facts.
const EMPTY = {
  overview: {
    stats: {
      active: 0,
      completed: 0,
      totalPushed: 0,
      totalPulled: 0,
      totalCompleted: null as number | null,
      totalFailed: null as number | null,
      uptime: null as number | null,
    },
    memory: { heapUsed: 0, rss: 0 },
    crons: { total: 0 },
  },
  storage: {} as Pick<StorageStatusFlat, 'diskFull' | 'error' | 'since'>,
  failedTotal: 0,
  readyTotal: 0,
};

export function UsagePro() {
  const { data, error, loading, refetch } = usePolledData(async (signal) => {
    // /storage is the honest disk-health source ({ ok, data: { diskFull, … } });
    // the /dashboard storage blob is what the classic page misread.
    const [overview, storage, summary] = await Promise.all([
      bq.overview({ signal }),
      bq.storage(signal),
      bq.queuesSummary(signal),
    ]);
    if (!storage?.data || typeof storage.data.diskFull !== 'boolean') {
      throw new Error('Storage status response is missing disk health data');
    }
    // Reject an incomplete /dashboard body here so usePolledData reports it
    // (or keeps the last good snapshot) instead of render-time destructuring
    // crashing. Usage also renders heap size, which the shared check omits.
    assertRenderableOverview(overview);
    if (!Number.isFinite(overview.memory.heapUsed)) {
      throw new Error('Malformed /dashboard response: memory.heapUsed is missing or non-numeric.');
    }
    // Failed jobs summed across queues — stats.totalFailed is a session counter
    // that zeroes on server restart, useless for a "cumulative usage" page.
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
          totalPushed: overview.stats.totalPushed,
          totalPulled: overview.stats.totalPulled,
          // Session counters: an older server without them shows "—", never zero.
          totalCompleted: finiteOrNull(overview.stats.totalCompleted),
          totalFailed: finiteOrNull(overview.stats.totalFailed),
          uptime: floorUptimeMinutes(overview.stats.uptime),
        },
        memory: { heapUsed: overview.memory.heapUsed, rss: overview.memory.rss },
        crons: { total: overview.crons.total },
      },
      storage: {
        diskFull: storage.data.diskFull,
        error: storage.data.error,
        since: storage.data.since,
      },
      failedTotal,
      readyTotal,
    };
  }, []);

  if (loading && !data && !error) return <LoadingState label="Loading usage…" />;
  if (error && !data) {
    return (
      <div>
        <PageHeader title="Usage" description="Cumulative resource usage is unavailable." />
        <ErrorState error={error} onRetry={refetch} />
      </div>
    );
  }

  const d = data ?? EMPTY;
  const { stats, memory, crons } = d.overview;
  const { storage, failedTotal, readyTotal } = d;
  // Outcomes processed since the broker started. Retained counts are no rate
  // base: removeOnComplete drops finished jobs while failures stay stored.
  const rate =
    stats.totalCompleted == null || stats.totalFailed == null
      ? null
      : errorRate(stats.totalCompleted, stats.totalFailed);
  // stats.uptime from /dashboard is milliseconds; formatUptime expects seconds.
  const uptime = stats.uptime == null ? '—' : formatUptime(stats.uptime / 1000);

  return (
    <div>
      <PageHeader
        title="Usage"
        description="Cumulative resource usage on the connected server."
        live={!!data && !error}
      />
      {error && (
        <OfflineBanner
          message="Usage refresh failed — showing the last successful snapshot."
          onRetry={refetch}
        />
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Completed"
          value={formatNumber(stats.completed)}
          tone="green"
          hint="retained jobs"
        />
        <StatCard
          label="Failed"
          value={formatNumber(failedTotal)}
          tone={failedTotal ? 'red' : 'default'}
          hint="retained jobs"
        />
        <StatCard
          label="Ready backlog"
          value={formatNumber(readyTotal)}
          tone="amber"
          hint="waiting + prioritized"
        />
        <StatCard label="Active" value={formatNumber(stats.active)} tone="blue" />
        <StatCard
          label="Error Rate"
          value={rate == null ? '—' : formatPercent(rate)}
          tone={rate == null ? 'default' : rate > 0.05 ? 'red' : 'green'}
          hint="since restart"
        />
        <StatCard label="Uptime" value={uptime} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Runtime" />
          <dl className="divide-y divide-line text-sm">
            <Row label="Jobs pushed (since restart)" value={formatNumber(stats.totalPushed)} />
            <Row label="Jobs pulled (since restart)" value={formatNumber(stats.totalPulled)} />
            <Row label="Jobs completed (since restart)" value={countOrDash(stats.totalCompleted)} />
            <Row label="Jobs failed (since restart)" value={countOrDash(stats.totalFailed)} />
            <Row label="Heap used" value={formatBytes(memory.heapUsed * 1024 * 1024)} />
            <Row label="RSS" value={formatBytes(memory.rss * 1024 * 1024)} />
            <Row label="Cron jobs" value={String(crons.total)} />
          </dl>
        </Card>
        <Card>
          <CardHeader title="Storage" />
          {storage.diskFull ? (
            <div className="rounded-lg border border-red-500/25 bg-red-500/[0.06] px-4 py-3">
              <div className="font-semibold text-danger">Disk full — writes suspended</div>
              {storage.error && <div className="mt-1 text-xs text-muted">{storage.error}</div>}
              {storage.since != null && (
                <div className="mt-1 text-xs text-faint">
                  since {formatRelativeTime(storage.since)}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3">
              <div className="font-semibold text-success">Healthy</div>
              <div className="mt-1 text-xs text-faint">Disk writes are being accepted.</div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

const finiteOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const countOrDash = (value: number | null) => (value == null ? '—' : formatNumber(value));

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium text-fg">{value}</dd>
    </div>
  );
}
