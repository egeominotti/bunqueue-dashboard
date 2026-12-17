import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatusDot } from '@/components/ui/StatusBadge';
import { serverInfoApi } from '@/lib/bq/serverApi';
import { cn } from '@/lib/cn';
import { connectionHostLabel } from '@/lib/connectionLabel';
import {
  errorRate,
  formatBytes,
  formatNumber,
  formatRelativeTime,
  formatUptime,
} from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import { CyberTelemetryDeck } from './overview/CyberTelemetryDeck';
import {
  assertRenderableOverview,
  EMPTY_OVERVIEW,
  projectOverviewSnapshot,
} from './overview/model';
import { OverviewQueueTable, RecentActivity } from './overview/OverviewSections';

export { assertRenderableOverview } from './overview/model';

const MAX_SPARK_SAMPLES = 44;

export function OverviewPro() {
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const refreshMs = useConnectionStore((s) => s.refreshMs);
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const mountedRef = useRef(true);
  const lastOkRef = useRef<{ scope: string; at: number } | null>(null);
  const [staleSince, setStaleSince] = useState<{ scope: string; at: number } | null>(null);
  const historyRef = useRef<{ scope: string; points: number[] }>({
    scope: connKey,
    points: [],
  });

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
        const projected = projectOverviewSnapshot(overview, summary);
        const sample = Math.max(
          0,
          projected.overview.throughput.pushPerSec + projected.overview.throughput.pullPerSec
        );
        const prev = historyRef.current.scope === connKey ? historyRef.current.points : [];
        const points =
          prev.length === 0 || prev[prev.length - 1] !== sample
            ? [...prev, sample].slice(-MAX_SPARK_SAMPLES)
            : prev;
        historyRef.current = { scope: connKey, points };
        return { snapshot: projected, sparkPoints: points };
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

  const d = data?.snapshot ?? EMPTY_OVERVIEW;
  const sparkPoints = data?.sparkPoints ?? [];
  const { overview, queuesTotal, details, failedTotal } = d;
  const { stats, memory, crons } = overview;

  const rate = errorRate(stats.completed, failedTotal);
  const host = connectionHostLabel(baseUrl);
  const uptime = stats.uptime == null ? '—' : formatUptime(stats.uptime / 1000);
  const ram = formatBytes(memory.rss * 1024 * 1024);
  const degraded = !!error;
  const live = !!data && !error;

  return (
    <div>
      {error && (
        <OfflineBanner
          message="Connection lost — showing the last successful overview snapshot."
          onRetry={refetch}
        />
      )}

      {/* Single unified bunqueue top cockpit frame: title + status strip fused
          directly over the 3-column telemetry band (THROUGHPUT | LATENCY | TOTALS). */}
      <section
        aria-label="Live telemetry"
        className={cn(
          'overflow-hidden rounded-xl border bg-surface',
          degraded ? 'border-warning/45' : 'border-line'
        )}
      >
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-line px-3.5 py-2 text-xs',
            degraded ? 'bg-warning/10' : 'bg-surface-2/60'
          )}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="text-xs font-bold tracking-tight text-accent">Overview</h1>
            <span aria-hidden="true" className="text-line-strong">
              ·
            </span>
            <span className="truncate text-fg">{host}</span>
            {overview.cluster && (
              <>
                <span aria-hidden="true" className="text-line-strong">
                  ·
                </span>
                <Link
                  to="/fleet"
                  title={`PostgreSQL HA cluster (${overview.cluster.namespace}) — broker ${overview.cluster.brokerId}`}
                  className={cn(
                    'rounded border px-1.5 py-0.5 text-[0.714rem] font-bold uppercase tracking-wider tnum transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                    overview.cluster.stale > 0
                      ? 'border-warning/50 bg-warning/15 text-warning light:border-amber-600/40 light:bg-amber-50 light:text-amber-900'
                      : 'border-success/40 bg-success/10 text-success hover:border-line-cyan hover:text-cyan light:border-emerald-600/40 light:bg-emerald-50 light:text-emerald-900'
                  )}
                >
                  CLUSTER {overview.cluster.online}/{overview.cluster.total}
                  {overview.cluster.stale > 0 ? ` (${overview.cluster.stale} stale)` : ''}
                </Link>
              </>
            )}
            <span aria-hidden="true" className="text-line-strong">
              ·
            </span>
            {live ? (
              <StatusDot label="Live" tone="green" />
            ) : (
              <StatusDot label="Stale" tone="amber" />
            )}
            <span className="hidden text-[0.786rem] text-muted sm:inline">
              {degraded ? 'Connection lost — showing last known data' : 'bunqueue server connected'}
            </span>
            <span className="sr-only sm:hidden">
              {degraded ? 'Connection lost — showing last known data' : 'bunqueue server connected'}
            </span>
            {degraded && (
              <span className="text-[0.786rem] text-warning">
                · last updated{' '}
                {staleSince?.scope === connKey ? formatRelativeTime(staleSince.at) : 'never'}
              </span>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 text-[0.786rem] text-muted tnum">
            <span className="hidden text-faint xl:inline">
              Done <span className="text-success">{formatNumber(stats.completed)}</span>
            </span>
            <Link
              to="/failures"
              className="hidden rounded-sm hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:inline"
            >
              Failed{' '}
              <span className={failedTotal > 0 ? 'font-bold text-danger' : 'text-faint'}>
                {formatNumber(failedTotal)}
              </span>
            </Link>
            <Link
              to="/queues"
              className="hidden rounded-sm hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:inline"
            >
              Queues <span className="text-fg">{formatNumber(queuesTotal)}</span>
              <span className="text-faint"> ({crons.total} cron)</span>
            </Link>
            <span aria-hidden="true" className="hidden text-line-strong md:inline">
              │
            </span>
            <span className="text-faint">{refreshMs}ms</span>
            <span aria-hidden="true" className="text-line-strong">
              │
            </span>
            <span>up {uptime}</span>
            <span aria-hidden="true" className="text-line-strong">
              │
            </span>
            <span>RSS {ram}</span>
            <span aria-hidden="true" className="hidden text-line-strong sm:inline">
              │
            </span>
            <span
              className={cn(
                'hidden font-bold uppercase sm:inline',
                degraded ? 'text-warning' : 'text-success'
              )}
            >
              {degraded ? 'Stale' : 'Online'}
            </span>
          </div>
        </div>

        <CyberTelemetryDeck snapshot={d} rate={rate} sparkPoints={sparkPoints} embedded />
      </section>

      <OverviewQueueTable details={details} total={queuesTotal} />

      <RecentActivity />
    </div>
  );
}
