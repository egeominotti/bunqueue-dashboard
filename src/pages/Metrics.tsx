import { Card, CardHeader } from '@/components/ui/Card';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import { formatBytes, formatNumber } from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import { type ClassicMetricsData, parseClassicMetrics } from './classicPayloads';

const EMPTY: ClassicMetricsData = {
  stats: { totalPushed: 0, totalPulled: 0, totalCompleted: 0, totalFailed: 0 },
  throughput: { pushPerSec: 0, pullPerSec: 0, completePerSec: 0, failPerSec: 0 },
  latency: { averages: {}, percentiles: {} },
  memory: { heapUsed: 0, heapTotal: 0, rss: 0 },
  collections: {},
};

export function Metrics() {
  const { data, error, loading, refetch } = usePolledData(
    async (signal) => parseClassicMetrics(await api.overview(signal)),
    []
  );

  if (loading && !data && !error) return <LoadingState label="Loading metrics…" />;
  if (error && !data) {
    return (
      <div>
        <PageHeader title="Metrics" description="Throughput, latency, and resource internals." />
        <ErrorState error={error} onRetry={refetch} />
      </div>
    );
  }

  const { stats, throughput, latency, memory, collections } = data ?? EMPTY;

  // Percentiles are nested per-operation ({ push: { p50, p95, p99 }, … }).
  // Flatten to "push p95" → value so the flat KvList renders real numbers.
  const flatPercentiles: Record<string, number> = {};
  for (const [op, p] of Object.entries(latency.percentiles ?? {})) {
    if (p && typeof p === 'object') {
      if (typeof p.p50 === 'number' && Number.isFinite(p.p50)) flatPercentiles[`${op} p50`] = p.p50;
      if (typeof p.p95 === 'number' && Number.isFinite(p.p95)) flatPercentiles[`${op} p95`] = p.p95;
      if (typeof p.p99 === 'number' && Number.isFinite(p.p99)) flatPercentiles[`${op} p99`] = p.p99;
    }
  }

  return (
    <div>
      {error && (
        <OfflineBanner
          message="Metrics refresh failed — showing the last successful snapshot."
          onRetry={refetch}
        />
      )}
      <PageHeader
        title="Metrics"
        description="Throughput, latency, and resource internals."
        live={!!data && !error}
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Pushed /s" value={throughput.pushPerSec.toFixed(1)} compact />
        <StatCard label="Pulled /s" value={throughput.pullPerSec.toFixed(1)} tone="blue" compact />
        <StatCard
          label="Completed /s"
          value={throughput.completePerSec.toFixed(1)}
          tone="green"
          compact
        />
        <StatCard label="Failed /s" value={throughput.failPerSec.toFixed(1)} tone="red" compact />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Totals since restart" />
          <KvGrid
            rows={[
              ['Pushed', formatNumber(stats.totalPushed)],
              ['Pulled', formatNumber(stats.totalPulled)],
              ['Completed', formatNumber(stats.totalCompleted)],
              ['Failed', formatNumber(stats.totalFailed)],
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Memory" />
          <KvGrid
            rows={[
              ['Heap Used', formatBytes(memory.heapUsed * 1024 * 1024)],
              ['Heap Total', formatBytes(memory.heapTotal * 1024 * 1024)],
              ['RSS', formatBytes(memory.rss * 1024 * 1024)],
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Latency — percentiles (ms)" />
          <KvList record={flatPercentiles} suffix="ms" />
        </Card>
        <Card>
          <CardHeader title="Latency — averages (ms)" />
          <KvList record={latency.averages} suffix="ms" />
        </Card>
      </div>

      <div className="mt-6">
        <Card>
          <CardHeader title="In-memory collections" />
          <KvList record={collections} />
        </Card>
      </div>
    </div>
  );
}

function KvGrid({ rows }: { rows: Array<[string, string]> }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {rows.map(([k, v]) => (
        <div key={k}>
          <div className="text-[0.786rem] font-medium uppercase tracking-wider text-faint">{k}</div>
          <div className="mt-1 text-xl font-semibold tnum text-fg">{v}</div>
        </div>
      ))}
    </div>
  );
}

function KvList({ record, suffix }: { record: Record<string, number>; suffix?: string }) {
  const entries = Object.entries(record ?? {});
  if (entries.length === 0) return <p className="py-4 text-sm text-faint">No data.</p>;
  return (
    <dl className="divide-y divide-line">
      {entries.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between py-2 text-sm">
          <dt className="font-mono text-xs text-muted">{k}</dt>
          <dd className="tnum font-medium text-fg">
            {typeof v === 'number' && Number.isFinite(v) ? (
              <>
                {formatNumber(Math.round(v * 100) / 100)}
                {suffix && <span className="ml-1 text-xs text-faint">{suffix}</span>}
              </>
            ) : (
              '—'
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
