import { Link } from 'react-router';
import { AreaChart } from '@/components/ui/AreaChart';
import { Card, CardHeader } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { IconArrowRight } from '@/components/ui/icons';
import { SegmentedBar } from '@/components/ui/SegmentedBar';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { JobFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { formatDuration, formatNumber, formatPercent } from '@/lib/format';
import { type QueueDepthCounts, useQueueDepth } from './useQueueDepth';

export function RecentQueueJobs({
  name,
  jobs,
  error,
}: {
  name: string;
  jobs: JobFull[];
  error: string | null;
}) {
  return (
    <Card padded={false} className="mb-5 overflow-hidden">
      <div className="flex items-center justify-between bg-bg/50 px-4 py-2.5">
        <h2 className="font-mono text-sm font-semibold text-fg">Recent jobs</h2>
        <Link
          to={`/jobs?queue=${encodeURIComponent(name)}`}
          className="flex items-center gap-1 rounded font-mono text-xs text-muted hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
        >
          View all <IconArrowRight className="size-3.5" />
        </Link>
      </div>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full font-mono text-xs">
          <thead>
            <tr className="border-b border-line text-left text-[0.714rem] uppercase tracking-wider text-faint">
              <th className="px-4 py-2.5 font-medium">ID</th>
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">State</th>
              <th className="px-4 py-2.5 text-right font-medium">Attempts</th>
              <th className="px-4 py-2.5 text-right font-medium">Duration</th>
            </tr>
          </thead>
          <tbody>
            {error ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-xs text-danger">
                  Could not load recent jobs — {error}. Retry the page.
                </td>
              </tr>
            ) : jobs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-xs text-faint">
                  No recent jobs.
                </td>
              </tr>
            ) : (
              jobs.map((job) => (
                <tr
                  key={job.id}
                  className="border-b border-line/70 last:border-0 transition-colors hover:bg-surface-active/55"
                >
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1">
                      <Link
                        to={`/job?id=${encodeURIComponent(job.id)}`}
                        className="rounded font-mono text-xs text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
                      >
                        {job.id}
                      </Link>
                      <CopyButton value={job.id} />
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{job.name ?? 'default'}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={job.state ?? 'unknown'} />
                  </td>
                  <td className="px-4 py-2.5 text-right tnum text-muted">
                    {job.attempts ?? 0} / {job.maxAttempts ?? '?'}
                  </td>
                  <td className="px-4 py-2.5 text-right tnum text-muted">
                    {formatDuration(
                      job.startedAt && job.completedAt ? job.completedAt - job.startedAt : undefined
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function PriorityHistogram({ counts }: { counts: Record<string, number> }) {
  const rows = Object.entries(counts ?? {})
    .map(([priority, count]) => [Number(priority), count] as const)
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[0] - left[0]);
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map(([, count]) => count));
  return (
    <Card className="mb-6">
      <CardHeader title="Jobs by priority" />
      <div className="flex flex-col gap-2">
        {rows.map(([priority, count]) => (
          <div key={priority} className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-right font-mono text-xs text-muted">
              p{priority}
            </span>
            <SegmentedBar
              size="md"
              className="flex-1"
              total={max}
              segments={[{ key: 'p', value: count, colorClass: 'bg-cyan' }]}
            />
            <span className="w-14 shrink-0 tnum text-xs text-fg">{formatNumber(count)}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-faint">Higher p = higher priority. Waiting jobs only.</p>
    </Card>
  );
}

export function BacklogDepthCard({
  name,
  counts,
  rate,
}: {
  name: string;
  counts: QueueDepthCounts | null;
  rate: number | null;
}) {
  const { depth, trend } = useQueueDepth(name, counts);
  return (
    <Card className="mb-6">
      <CardHeader
        title="Backlog depth"
        action={
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[0.786rem] font-medium',
              trend.draining
                ? 'bg-emerald-500/10 text-success'
                : trend.label === 'accumulating'
                  ? 'bg-red-500/10 text-danger'
                  : 'bg-surface-2 text-muted'
            )}
          >
            {trend.label}
          </span>
        }
      />
      {depth.length < 2 ? (
        <p className="py-6 text-center text-xs text-faint">
          Sampling… the backlog trend appears after a few polls.
        </p>
      ) : (
        <AreaChart
          height={140}
          ariaLabel={`${name} backlog depth`}
          series={[{ label: 'depth', color: 'var(--cyan)', points: depth, area: true }]}
        />
      )}
      <div className="mt-1 flex items-center justify-between text-xs text-faint">
        <span>waiting + prioritized + active + delayed + waiting-children + paused</span>
        <span className="tnum">Error rate {rate == null ? '—' : formatPercent(rate)}</span>
      </div>
    </Card>
  );
}
