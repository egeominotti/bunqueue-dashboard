import { useMemo, useState } from 'react';
import { OfflineBanner } from '@/components/ui/feedback';
import { IconArrowRight } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { SafeLink } from '@/components/ui/SafeLink';
import { bq } from '@/lib/bq';
import type { QueueSummaryFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { errorRate, formatCompact, formatNumber } from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import { useThroughputSeries } from '@/lib/useThroughputSeries';
import { MetricsStatusPanels } from './metrics/MetricsStatusPanels';
import { OperationLatency, PerQueueMetrics } from './metrics/MetricsTables';
import { ThroughputCharts } from './metrics/ThroughputCharts';

const PAGE_SIZE = 15;
const EMPTY_DETAILS: QueueSummaryFull[] = [];

export function MetricsPro() {
  const series = useThroughputSeries(60);
  const [page, setPage] = useState(0);
  const { data, error, loading, refetch } = usePolledData(
    async (signal) => ({ details: await bq.queuesSummary(signal) }),
    []
  );
  const details = data?.details ?? EMPTY_DETAILS;
  const pageCount = Math.max(1, Math.ceil(details.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = useMemo(
    () => details.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE),
    [details, safePage]
  );
  const stats = series.latest?.stats;
  const throughput = series.latest?.throughput;
  const latency = series.latest?.latency;
  // Processed outcomes since the broker started. Retained counts are not a rate
  // base: removeOnComplete drops finished jobs while failures stay stored.
  const rate = stats ? errorRate(stats.totalCompleted, stats.totalFailed) : null;
  const summaryLoading = loading && !data && !error;
  const live = !!series.latest && !series.error && !!data && !error;
  const empty =
    error && !data
      ? `Queue metrics unavailable — ${error.message}`
      : summaryLoading
        ? 'Loading queue metrics…'
        : 'No queues yet.';
  return (
    <div>
      <PageHeader
        title="Metrics"
        description="Real-time throughput, depth, and TCP operation latency."
        live={live}
        actions={
          <SafeLink
            to="/metrics/history"
            className="flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:border-line-cyan hover:bg-surface-active hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Metric history <IconArrowRight className="size-3.5" />
          </SafeLink>
        }
      />
      {error && (
        <OfflineBanner message={`Queue metrics unavailable — ${error.message}`} onRetry={refetch} />
      )}
      {series.error && (
        <OfflineBanner
          message={`Live telemetry unavailable — ${series.error.message}. Reconnecting automatically.`}
        />
      )}
      {summaryLoading && (
        <div role="status" className="mb-3 text-xs text-muted">
          Loading per-queue metrics…
        </div>
      )}
      {!series.latest && !series.error && (
        <div role="status" className="mb-3 text-xs text-muted">
          Connecting live telemetry…
        </div>
      )}

      {/* Single unified 4-cell framed telemetry strip */}
      <div className="mb-4 grid grid-cols-2 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface md:grid-cols-4 md:divide-x md:divide-y-0">
        <div className="flex items-baseline justify-between px-3.5 py-2.5">
          <div className="text-[0.714rem] font-semibold uppercase tracking-wider text-faint">
            Completed <span className="normal-case tracking-normal">since restart</span>
          </div>
          <div className="text-base font-bold text-success tnum">
            {stats ? formatCompact(stats.totalCompleted) : '—'}
          </div>
        </div>
        <div className="flex items-baseline justify-between px-3.5 py-2.5">
          <div className="text-[0.714rem] font-semibold uppercase tracking-wider text-faint">
            Failed <span className="normal-case tracking-normal">since restart</span>
          </div>
          <div
            className={cn(
              'text-base font-bold tnum',
              stats?.totalFailed ? 'text-danger' : 'text-faint'
            )}
          >
            {stats ? formatNumber(stats.totalFailed) : '—'}
          </div>
        </div>
        <div className="flex items-baseline justify-between px-3.5 py-2.5">
          <div className="text-[0.714rem] font-semibold uppercase tracking-wider text-faint">
            Push/sec
          </div>
          <div className="text-base font-bold text-cyan tnum">
            {throughput && Number.isFinite(throughput.pushPerSec)
              ? throughput.pushPerSec.toFixed(1)
              : '—'}
          </div>
        </div>
        <div className="flex items-baseline justify-between px-3.5 py-2.5">
          <div className="text-[0.714rem] font-semibold uppercase tracking-wider text-faint">
            Pull/sec
          </div>
          <div className="text-base font-bold text-accent tnum">
            {throughput && Number.isFinite(throughput.pullPerSec)
              ? throughput.pullPerSec.toFixed(1)
              : '—'}
          </div>
        </div>
      </div>

      <ThroughputCharts series={series} />
      <MetricsStatusPanels rate={rate} stats={stats} />
      <OperationLatency latency={latency} />
      <PerQueueMetrics
        rows={pageRows}
        total={details.length}
        page={page}
        pageSize={PAGE_SIZE}
        onPage={setPage}
        empty={empty}
      />
    </div>
  );
}
