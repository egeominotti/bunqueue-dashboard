import { memo } from 'react';
import { Card } from '@/components/ui/Card';
import { Pagination } from '@/components/ui/Pagination';
import { SafeLink } from '@/components/ui/SafeLink';
import { SegmentedBar } from '@/components/ui/SegmentedBar';
import type { QueueSummaryFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { formatMs, formatNumber } from '@/lib/format';
import type { useThroughputSeries } from '@/lib/useThroughputSeries';

const OPS = ['push', 'pull', 'ack'] as const;
const P99_WARN_MS = 100;

type LatencyProp =
  | NonNullable<ReturnType<typeof useThroughputSeries>['latest']>['latency']
  | undefined;

function sameLatency(prev: { latency: LatencyProp }, next: { latency: LatencyProp }): boolean {
  if (prev.latency === next.latency) return true;
  if (!prev.latency || !next.latency) return false;
  for (const op of OPS) {
    if (!Object.is(prev.latency.averages?.[`${op}Ms`], next.latency.averages?.[`${op}Ms`])) {
      return false;
    }
    const a = prev.latency.percentiles?.[op];
    const b = next.latency.percentiles?.[op];
    if (!Object.is(a?.p50, b?.p50) || !Object.is(a?.p95, b?.p95) || !Object.is(a?.p99, b?.p99)) {
      return false;
    }
  }
  return true;
}

export const OperationLatency = memo(function OperationLatency({
  latency,
}: {
  latency: LatencyProp;
}) {
  return (
    <Card className="mb-5 overflow-hidden" padded={false}>
      <div className="border-b border-line bg-bg/50 px-4 py-3">
        <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-accent">
          Operation Latency
        </h2>
        <p className="mt-0.5 font-mono text-[0.786rem] text-faint">
          TCP round-trip per operation (p50 / p95 / p99, milliseconds)
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full font-mono text-xs">
          <thead>
            <tr className="border-b border-line text-left text-[0.714rem] uppercase tracking-wider text-faint">
              <th className="px-4 py-2.5 font-medium">Operation</th>
              <th className="px-4 py-2.5 text-right font-medium">Avg</th>
              <th className="px-4 py-2.5 text-right font-medium text-cyan">p50</th>
              <th className="px-4 py-2.5 text-right font-medium text-warning">p95</th>
              <th className="px-4 py-2.5 text-right font-medium text-accent">p99</th>
            </tr>
          </thead>
          <tbody>
            {OPS.map((operation) => {
              const percentile = latency?.percentiles?.[operation];
              const average = latency?.averages?.[`${operation}Ms`];
              return (
                <tr
                  key={operation}
                  className="border-b border-line/70 last:border-0 hover:bg-surface-2/40"
                >
                  <td className="px-4 py-2.5 font-semibold capitalize text-fg">{operation}</td>
                  <td className="px-4 py-2.5 text-right tnum text-muted">{formatMs(average)}</td>
                  <td className="px-4 py-2.5 text-right tnum text-cyan">
                    {formatMs(percentile?.p50)}
                  </td>
                  <td className="px-4 py-2.5 text-right tnum text-warning">
                    {formatMs(percentile?.p95)}
                  </td>
                  <td
                    className={cn(
                      'px-4 py-2.5 text-right tnum font-semibold',
                      (percentile?.p99 ?? 0) > P99_WARN_MS ? 'text-danger' : 'text-accent'
                    )}
                  >
                    {formatMs(percentile?.p99)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}, sameLatency);

export const PerQueueMetrics = memo(function PerQueueMetrics({
  rows,
  total,
  page,
  pageSize,
  onPage,
  empty,
}: {
  rows: QueueSummaryFull[];
  total: number;
  page: number;
  pageSize: number;
  onPage: (page: number) => void;
  empty: string;
}) {
  const maxLoad = rows.reduce((max, q) => {
    const load = q.counts.waiting + q.counts.prioritized + q.counts.active + q.counts.failed;
    return load > max ? load : max;
  }, 1);

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="border-b border-line bg-bg/50 px-4 py-3">
        <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-cyan">
          Per-Queue Metrics
        </h2>
        <p className="mt-0.5 font-mono text-[0.786rem] text-faint">Job counts breakdown by queue</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full font-mono text-xs">
          <thead>
            <tr className="border-b border-line text-left text-[0.714rem] uppercase tracking-wider text-faint">
              <th className="px-4 py-2.5 font-medium">Queue</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 text-right font-medium">Waiting</th>
              <th className="px-3 py-2.5 text-right font-medium">Prioritized</th>
              <th className="px-3 py-2.5 text-right font-medium">Active</th>
              <th className="px-3 py-2.5 text-right font-medium">Completed</th>
              <th className="px-3 py-2.5 text-right font-medium">Failed</th>
              <th className="w-28 px-4 py-2.5 font-medium">Load</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-xs text-faint">
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((queue) => (
                <tr
                  key={queue.name}
                  className="border-b border-line/70 last:border-0 hover:bg-surface-active/60"
                >
                  <td className="px-4 py-2.5 font-semibold text-cyan">
                    <SafeLink
                      to={`/queues/${encodeURIComponent(queue.name)}`}
                      className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
                    >
                      {queue.name}
                    </SafeLink>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={cn(
                        'text-[0.786rem] font-semibold uppercase tracking-wide',
                        queue.paused ? 'text-orange-400 light:text-orange-700' : 'text-success'
                      )}
                    >
                      {queue.paused ? 'paused' : 'active'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right tnum text-warning">
                    {formatNumber(queue.counts.waiting)}
                  </td>
                  <td className="px-3 py-2.5 text-right tnum text-orange-400 light:text-orange-700">
                    {formatNumber(queue.counts.prioritized)}
                  </td>
                  <td className="px-3 py-2.5 text-right tnum text-blue-400 light:text-blue-700">
                    {formatNumber(queue.counts.active)}
                  </td>
                  <td className="px-3 py-2.5 text-right tnum text-success">
                    {formatNumber(queue.counts.completed)}
                  </td>
                  <td className="px-3 py-2.5 text-right tnum text-danger">
                    {formatNumber(queue.counts.failed)}
                  </td>
                  <td className="px-4 py-2.5">
                    <SegmentedBar
                      size="xs"
                      total={maxLoad}
                      segments={[
                        { key: 'a', value: queue.counts.active, colorClass: 'bg-success' },
                        {
                          key: 'w',
                          value: queue.counts.waiting + queue.counts.prioritized,
                          colorClass: 'bg-cyan',
                        },
                        { key: 'f', value: queue.counts.failed, colorClass: 'bg-danger' },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="px-4 pb-3">
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={onPage}
          label="queues"
        />
      </div>
    </Card>
  );
});
