import { memo } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { SegmentedBar } from '@/components/ui/SegmentedBar';
import { cn } from '@/lib/cn';
import { formatCompact, formatNumber, formatPercent, formatUptime } from '@/lib/format';
import type { useThroughputSeries } from '@/lib/useThroughputSeries';

type StatsProp = NonNullable<ReturnType<typeof useThroughputSeries>['latest']>['stats'] | undefined;

function sameStatusPanels(
  prev: { rate: number | null; stats: StatsProp },
  next: { rate: number | null; stats: StatsProp }
): boolean {
  if (!Object.is(prev.rate, next.rate)) return false;
  if (prev.stats === next.stats) return true;
  if (!prev.stats || !next.stats) return false;
  return (
    prev.stats.waiting === next.stats.waiting &&
    prev.stats.active === next.stats.active &&
    prev.stats.delayed === next.stats.delayed &&
    prev.stats.dlq === next.stats.dlq &&
    prev.stats.totalPushed === next.stats.totalPushed &&
    prev.stats.totalPulled === next.stats.totalPulled &&
    formatUptime(prev.stats.uptime / 1000) === formatUptime(next.stats.uptime / 1000)
  );
}

export const MetricsStatusPanels = memo(function MetricsStatusPanels({
  rate,
  stats,
}: {
  rate: number | null;
  stats: StatsProp;
}) {
  return (
    <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Error Rate" />
        <p className="-mt-2 mb-4 font-mono text-[0.786rem] text-faint">
          Failed share of jobs processed since the server started
        </p>
        <div className="flex items-center justify-around">
          <Rate
            value={rate == null ? '—' : formatPercent(1 - rate)}
            label="success rate"
            success={rate != null}
          />
          <Rate
            value={rate == null ? '—' : formatPercent(rate)}
            label="error rate"
            danger={rate != null && rate > 0.05}
          />
        </div>
        <SegmentedBar
          size="md"
          className="mt-4"
          total={1}
          segments={
            rate == null
              ? []
              : [
                  {
                    key: 'ok',
                    value: Math.max(0, 1 - rate),
                    colorClass: 'bg-success',
                    label: 'OK',
                  },
                  {
                    key: 'err',
                    value: Math.max(0, rate),
                    colorClass: 'bg-danger',
                    label: 'Failed',
                  },
                ]
          }
        />
      </Card>
      <Card>
        <CardHeader title="Server Overview" />
        <p className="-mt-2 mb-3 font-mono text-[0.786rem] text-faint">
          Current server-wide statistics
        </p>
        <dl className="divide-y divide-line/70 font-mono text-xs">
          <ServerRow
            color="bg-cyan"
            label="Standard waiting"
            value={stats ? formatNumber(stats.waiting) : '—'}
          />
          <ServerRow
            color="bg-success"
            label="Processing"
            value={stats ? formatNumber(stats.active) : '—'}
          />
          <ServerRow
            color="bg-warning"
            label="Delayed"
            value={stats ? formatNumber(stats.delayed) : '—'}
          />
          <ServerRow
            color="bg-danger"
            label="Dead Letter"
            value={stats ? formatNumber(stats.dlq) : '—'}
          />
          <ServerRow
            color="bg-faint"
            label="Pushed (since restart)"
            value={stats ? formatCompact(stats.totalPushed) : '—'}
          />
          <ServerRow
            color="bg-faint"
            label="Pulled (since restart)"
            value={stats ? formatCompact(stats.totalPulled) : '—'}
          />
          <ServerRow
            color="bg-success"
            label="Uptime"
            value={stats ? formatUptime(stats.uptime / 1000) : '—'}
          />
        </dl>
      </Card>
    </div>
  );
}, sameStatusPanels);

function Rate({
  value,
  label,
  danger,
  success,
}: {
  value: string;
  label: string;
  danger?: boolean;
  success?: boolean;
}) {
  return (
    <div className="text-center font-mono">
      <div
        className={cn(
          'text-2xl font-bold tnum sm:text-3xl',
          danger ? 'text-danger' : success ? 'text-success' : 'text-fg'
        )}
      >
        {value}
      </div>
      <div className="mt-0.5 text-[0.786rem] uppercase tracking-wider text-faint">{label}</div>
    </div>
  );
}

function ServerRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2">
      <dt className="flex items-center gap-2 text-muted">
        <span className={cn('size-2 rounded-[2px]', color)} />
        {label}
      </dt>
      <dd className="font-semibold tnum text-fg">{value}</dd>
    </div>
  );
}
