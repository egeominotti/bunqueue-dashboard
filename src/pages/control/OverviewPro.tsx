import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Card } from '@/components/ui/Card';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { serverInfoApi } from '@/lib/bq/serverApi';
import { cn } from '@/lib/cn';
import {
  errorRate,
  formatBytes,
  formatCompact,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUptime,
} from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import {
  assertRenderableOverview,
  EMPTY_OVERVIEW,
  projectOverviewSnapshot,
  WAITING_AMBER_THRESHOLD,
} from './overview/model';
import { QueueMetric, RecentActivity, SectionHeading } from './overview/OverviewSections';

export { assertRenderableOverview } from './overview/model';

export function OverviewPro() {
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  // Wall-clock time of the last poll that succeeded, mirrored into state inside
  // the error path so React batches it with usePolledData's setError (zero
  // 1-frame "last updated never" flash and zero re-renders on steady polls).
  const mountedRef = useRef(true);
  const lastOkRef = useRef<{ scope: string; at: number } | null>(null);
  const [staleSince, setStaleSince] = useState<{ scope: string; at: number } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const { data, error, loading, refetch } = usePolledData(
    async (signal) => {
      try {
        const [overview, summary] = await Promise.all([
          serverInfoApi.overview({ signal }),
          serverInfoApi.queuesSummary(signal),
        ]);
        assertRenderableOverview(overview);
        lastOkRef.current = { scope: connKey, at: Date.now() };
        return projectOverviewSnapshot(overview, summary);
      } catch (failure) {
        if (!signal.aborted && mountedRef.current) {
          setStaleSince(lastOkRef.current?.scope === connKey ? lastOkRef.current : null);
        }
        throw failure;
      }
    },
    [connKey]
  );

  if (loading && !data && !error) return <LoadingState label="Loading overview…" />;
  if (error && !data) {
    return (
      <div>
        <PageHeader title="Overview" description="Real-time system health is unavailable." />
        <ErrorState error={error} onRetry={refetch} />
      </div>
    );
  }

  const d = data ?? EMPTY_OVERVIEW;
  const { overview, queuesTotal, details, failedTotal, readyTotal } = d;
  const { stats, throughput, memory, crons } = overview;
  // Recorded counts (stats.completed + per-queue failed sums), not the
  // totalCompleted/totalFailed session counters that zero on server restart.
  const rate = errorRate(stats.completed, failedTotal);
  const host = baseUrl === '/api' ? 'localhost:6790' : baseUrl.replace(/^https?:\/\//, '');
  // stats.uptime from /dashboard is milliseconds; formatUptime expects seconds.
  const uptime = stats.uptime == null ? '—' : formatUptime(stats.uptime / 1000);
  const ram = formatBytes(memory.rss * 1024 * 1024);
  // A truthy `error` means the latest poll failed; we keep rendering the last
  // known (or empty) data instead of a blocking error screen.
  const degraded = !!error;

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Real-time system health at a glance."
        live={!!data && !error}
      />
      {error && (
        <OfflineBanner
          message="Connection lost — showing the last successful overview snapshot."
          onRetry={refetch}
        />
      )}

      {/* Connection banner */}
      <div
        className={cn(
          'mb-6 flex flex-wrap items-center justify-between gap-y-2 rounded-xl border px-5 py-4',
          degraded
            ? 'border-amber-500/25 bg-amber-500/[0.06]'
            : 'border-emerald-500/25 bg-emerald-500/[0.06]'
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative flex size-2.5">
            {!degraded && (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            )}
            <span
              className={cn(
                'relative inline-flex size-2.5 rounded-full',
                degraded ? 'bg-amber-400' : 'bg-emerald-400'
              )}
            />
          </span>
          <div className="min-w-0">
            <div className={cn('font-semibold', degraded ? 'text-warning' : 'text-success')}>
              {degraded ? 'Connection lost — showing last known data' : 'bunqueue server connected'}
            </div>
            <div className="truncate font-mono text-xs text-muted">
              {host} · uptime {uptime} · {ram} RAM
              {degraded && (
                <>
                  {' '}
                  · last updated{' '}
                  {staleSince?.scope === connKey ? formatRelativeTime(staleSince.at) : 'never'}
                </>
              )}
            </div>
          </div>
        </div>
        <span
          className={cn(
            'rounded-full px-3 py-1 text-xs font-medium',
            degraded ? 'bg-amber-500/15 text-warning' : 'bg-emerald-500/15 text-success'
          )}
        >
          {degraded ? 'Stale' : 'Online'}
        </span>
      </div>

      {/* Primary health row — the "is something wrong" signals, full-size cards. */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard
          label="Error Rate"
          value={rate == null ? '—' : formatPercent(rate)}
          tone={rate == null ? 'default' : rate > 0.05 ? 'red' : 'green'}
          hint="failed / processed"
        />
        <StatCard
          label="Failed"
          value={formatNumber(failedTotal)}
          tone={failedTotal ? 'red' : 'default'}
          hint="recorded across queues"
          to="/failures"
        />
        <StatCard
          label="DLQ"
          value={formatNumber(stats.dlq)}
          tone={stats.dlq ? 'red' : 'default'}
          hint="dead-lettered jobs"
          to="/dlq"
        />
      </div>

      {/* Secondary row — throughput & inventory, compact. Uptime/RAM live in the
          banner above; the old API Keys card carried no operational signal. */}
      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Completed" value={formatNumber(stats.completed)} tone="green" compact />
        <StatCard
          label="Active"
          value={formatNumber(stats.active)}
          tone="blue"
          compact
          to="/jobs?status=active"
        />
        <StatCard
          label="Ready backlog"
          value={formatNumber(readyTotal)}
          tone={readyTotal > WAITING_AMBER_THRESHOLD ? 'amber' : 'default'}
          hint="waiting + prioritized"
          compact
          to="/jobs?status=waiting"
        />
        <StatCard
          label="Push/sec"
          value={throughput.pushPerSec.toFixed(1)}
          tone="accent"
          hint={`${formatCompact(stats.totalPushed)} since restart`}
          compact
        />
        <StatCard
          label="Pull/sec"
          value={throughput.pullPerSec.toFixed(1)}
          tone="accent"
          hint={`${formatCompact(stats.totalPulled)} since restart`}
          compact
        />
        <StatCard
          label="Queues"
          value={formatNumber(queuesTotal)}
          hint={`${crons.total} cron active`}
          compact
          to="/queues"
        />
      </div>

      {/* Queue Health — ranked worst-first (see the sort in the fetcher). */}
      <div className="mt-8">
        <SectionHeading title="Queue Health — most loaded" to="/queues" />
        {details.length === 0 ? (
          <Card>
            <p className="py-4 text-center text-sm text-faint">No queues yet.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {details.map((qd) => (
              <Link
                key={qd.name}
                to={`/queues/${encodeURIComponent(qd.name)}`}
                className="rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-sm font-medium text-accent">
                    {qd.name}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                      qd.paused
                        ? 'bg-orange-500/10 text-orange-400 light:text-orange-700'
                        : 'bg-emerald-500/10 text-success'
                    )}
                  >
                    {qd.paused ? 'paused' : 'active'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-faint">
                  <QueueMetric label="W" value={qd.counts?.waiting} tone="text-warning" />
                  <QueueMetric
                    label="P"
                    value={qd.counts?.prioritized}
                    tone="text-orange-400 light:text-orange-700"
                  />
                  <QueueMetric
                    label="A"
                    value={qd.counts?.active}
                    tone="text-blue-400 light:text-blue-700"
                  />
                  <QueueMetric label="C" value={qd.counts?.completed} tone="text-success" />
                  <QueueMetric label="F" value={qd.counts?.failed} tone="text-danger" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Recent Activity — its own SSE-subscribing leaf so live events re-render
          only this list, not the stat cards / queue-health grid above. */}
      <RecentActivity />
    </div>
  );
}
