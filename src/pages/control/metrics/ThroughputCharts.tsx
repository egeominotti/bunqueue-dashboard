import { AreaChart } from '@/components/ui/AreaChart';
import { Card } from '@/components/ui/Card';
import { EmptyState, LoadingState } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { depthTrend, type useThroughputSeries } from '@/lib/useThroughputSeries';

function throughputXLabels(sampleCount: number): string[] {
  const span = Math.max(1, sampleCount - 1);
  if (span < 4) {
    return [...Array.from({ length: span }, (_, index) => `-${span - index}s`), 'now'];
  }
  return [
    `-${span}s`,
    `-${Math.round(span * 0.75)}s`,
    `-${Math.round(span * 0.5)}s`,
    `-${Math.round(span * 0.25)}s`,
    'now',
  ];
}

export function ThroughputCharts({ series }: { series: ReturnType<typeof useThroughputSeries> }) {
  const throughput = series.latest?.throughput;
  const trend = depthTrend(series.depth);
  const depthNow = series.depth.length ? series.depth[series.depth.length - 1] : null;
  const throughputLabels = throughputXLabels(series.push.length);
  const depthLabels = throughputXLabels(series.depth.length);
  const fallback = (title: string) =>
    series.error ? (
      <EmptyState title={`${title} unavailable`} hint={series.error.message} />
    ) : (
      <LoadingState label={`Connecting ${title.toLowerCase()}…`} />
    );
  return (
    <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
          <div className="flex items-baseline gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-cyan">
              Live Throughput
            </h2>
            <span className="text-[0.786rem] text-faint">60s window</span>
          </div>
          {throughput && (
            <div className="flex flex-wrap items-center gap-3 text-[0.786rem] text-faint tnum">
              <Legend color="#22d3ee" label="Push" value={throughput.pushPerSec} />
              <Legend color="#2dd48f" label="Done" value={throughput.completePerSec} />
              <Legend color="#fb5c7a" label="Fail" value={throughput.failPerSec} />
            </div>
          )}
        </div>
        {!series.latest ? (
          fallback('Live throughput')
        ) : (
          <AreaChart
            height={165}
            xLabels={throughputLabels}
            series={[
              { label: 'Pushed', color: '#22d3ee', points: series.push, area: true },
              { label: 'Completed', color: '#2dd48f', points: series.complete },
              { label: 'Failed', color: '#fb5c7a', points: series.fail },
            ]}
          />
        )}
      </Card>
      <Card>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
          <div className="flex items-baseline gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-accent">Queue Depth</h2>
            <span className="text-[0.786rem] text-faint">non-terminal backlog</span>
          </div>
          <div className="flex items-baseline gap-2.5 text-xs tnum">
            <span className="font-bold text-fg">
              {depthNow == null ? '—' : formatNumber(depthNow)}
            </span>
            <span
              className={cn(
                'text-[0.786rem] font-semibold',
                trend.label === 'draining'
                  ? 'text-success'
                  : trend.label === 'accumulating'
                    ? 'text-danger'
                    : 'text-faint'
              )}
            >
              {depthNow == null
                ? 'unavailable'
                : trend.label === 'steady'
                  ? 'steady'
                  : `${trend.slope > 0 ? '▲+' : '▼'}${trend.slope.toFixed(1)}/s · ${trend.label}`}
            </span>
          </div>
        </div>
        {!series.latest ? (
          fallback('Queue depth')
        ) : (
          <AreaChart
            height={165}
            xLabels={depthLabels}
            ariaLabel="queue depth chart"
            series={[
              {
                label: 'Depth',
                color: trend.draining ? '#2dd48f' : '#facc15',
                points: series.depth,
                area: true,
              },
            ]}
          />
        )}
      </Card>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="flex items-center gap-1">
      <span className="size-1.5 rounded-[1px]" style={{ background: color }} />
      {label}{' '}
      <span className="font-semibold text-fg">
        {Number.isFinite(value) ? `${value.toFixed(1)}/s` : '—'}
      </span>
    </span>
  );
}
