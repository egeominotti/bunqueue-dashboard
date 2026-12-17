import { Card, CardHeader } from '@/components/ui/Card';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import { formatBytes, formatNumber, formatRelativeTime, formatUptime } from '@/lib/format';
import type { StorageStatus } from '@/lib/types';
import { usePolledData } from '@/lib/usePolledData';
import { type ClassicUsageData, parseClassicUsage } from './classicPayloads';

const EMPTY: ClassicUsageData = {
  stats: {
    totalPushed: 0,
    totalPulled: 0,
    totalCompleted: 0,
    totalFailed: 0,
    uptime: 0,
  },
  memory: { heapUsed: 0, heapTotal: 0, rss: 0 },
  workers: { total: 0, active: 0 },
  crons: { total: 0 },
  storage: {} as StorageStatus,
};

export function Usage() {
  const { data, error, loading, refetch } = usePolledData(
    async (signal) => parseClassicUsage(await api.overview(signal)),
    []
  );

  if (loading && !data && !error) return <LoadingState label="Loading usage…" />;
  if (error && !data) {
    return (
      <div>
        <PageHeader title="Usage" description="Cumulative resource usage is unavailable." />
        <ErrorState error={error} onRetry={refetch} />
      </div>
    );
  }

  const { stats, memory, workers, crons, storage } = data ?? EMPTY;
  const diskKnown = typeof storage.diskFull === 'boolean';

  return (
    <div>
      <PageHeader
        title="Usage"
        description="Cumulative resource usage on the connected server."
        live={!!data && !error && diskKnown}
      />
      {error && (
        <OfflineBanner
          message="Usage refresh failed — showing the last successful snapshot."
          onRetry={refetch}
        />
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          label="Jobs Pushed"
          value={formatNumber(stats.totalPushed)}
          hint="since restart"
        />
        <StatCard
          label="Jobs Completed"
          value={formatNumber(stats.totalCompleted)}
          hint="since restart"
          tone="green"
        />
        <StatCard
          label="Jobs Failed"
          value={formatNumber(stats.totalFailed)}
          hint="since restart"
          tone={stats.totalFailed ? 'red' : 'default'}
        />
        <StatCard
          label="Jobs Pulled"
          value={formatNumber(stats.totalPulled)}
          hint="since restart"
          tone="blue"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Runtime" />
          <dl className="divide-y divide-line text-sm">
            <Row label="Uptime" value={formatUptime(stats.uptime / 1000)} />
            <Row label="Heap used" value={formatBytes(memory.heapUsed * 1024 * 1024)} />
            <Row label="RSS" value={formatBytes(memory.rss * 1024 * 1024)} />
            <Row
              label="Workers"
              value={`${formatNumber(workers.active)} active / ${formatNumber(workers.total)}`}
            />
            <Row label="Cron jobs" value={formatNumber(crons.total)} />
          </dl>
        </Card>
        <Card>
          <CardHeader title="Storage" />
          <dl className="divide-y divide-line text-sm">
            <Row
              label="Status"
              value={!diskKnown ? 'Unavailable' : storage.diskFull ? 'Disk full' : 'Healthy'}
            />
            <Row
              label="Disk full since"
              value={storage.diskFull ? formatRelativeTime(storage.since) : '—'}
            />
            {storage.error ? <Row label="Error" value={String(storage.error)} /> : null}
          </dl>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className={mono ? 'font-mono text-xs text-fg' : 'font-medium text-fg'}>{value}</dd>
    </div>
  );
}
