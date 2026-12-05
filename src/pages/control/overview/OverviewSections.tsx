import { Link } from 'react-router';
import { Card } from '@/components/ui/Card';
import { IconArrowRight } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { formatNumber, formatRelativeTime, formatShortId } from '@/lib/format';
import { useActivityStream } from '@/lib/useActivityStream';

export { OverviewQueueTable } from './OverviewQueueTable';

export function RecentActivity() {
  const { events, connected, error } = useActivityStream();
  return (
    <div className="mt-3.5">
      <Card padded={false} className="overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-2/60 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold text-fg">Recent Activity</h2>
            <span
              className={cn(
                'size-1.5 rounded-full',
                error ? 'bg-warning' : connected ? 'bg-success' : 'bg-faint'
              )}
              aria-hidden="true"
            />
          </div>
          <Link
            to="/logs"
            className="inline-flex items-center gap-1 rounded-sm text-[0.786rem] text-muted transition-colors hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            View All <IconArrowRight className="size-3" />
          </Link>
        </div>
        {error && events.length > 0 && (
          <p className="border-b border-line px-3.5 py-1.5 text-xs text-warning">
            Event stream unavailable — {error.message}. Reconnecting…
          </p>
        )}
        {events.length === 0 ? (
          <p
            role={error ? 'alert' : undefined}
            className={cn('px-3.5 py-3 text-center text-xs', error ? 'text-warning' : 'text-faint')}
          >
            {error
              ? `Event stream unavailable — ${error.message}. Reconnecting…`
              : connected
                ? 'Waiting for live activity…'
                : 'Connecting to the event stream…'}
          </p>
        ) : (
          <ul className="divide-y divide-line/60 text-xs">
            {events.slice(0, 8).map((event) => (
              <li
                key={event.seq}
                className="flex items-center justify-between gap-3 px-3.5 py-1.5 transition-colors hover:bg-surface-2/40"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn('size-1.5 shrink-0 rounded-full', activityDot(event.status))}
                  />
                  <div className="truncate">
                    {event.queue ? (
                      <Link
                        to={`/queues/${encodeURIComponent(event.queue)}`}
                        className="rounded-sm font-semibold text-fg hover:text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {event.queue}
                      </Link>
                    ) : (
                      <span className="font-semibold text-fg">—</span>
                    )}
                    <span className="text-faint"> · </span>
                    {event.jobId ? (
                      <Link
                        to={`/job?id=${encodeURIComponent(event.jobId)}`}
                        title={event.jobId}
                        className="rounded-sm text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {formatShortId(event.jobId)}
                      </Link>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                    <span className="text-faint"> · </span>
                    <span className="uppercase text-muted">{event.status}</span>
                  </div>
                </div>
                <span className="shrink-0 text-[0.786rem] text-faint tnum">
                  {formatRelativeTime(event.timestamp)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export function SectionHeading({ title, to }: { title: string; to: string }) {
  return (
    <div className="mb-2.5 flex items-center justify-between">
      <h2 className="text-xs font-bold uppercase tracking-wider text-fg">{title}</h2>
      <Link
        to={to}
        className="flex items-center gap-1 rounded-sm text-xs text-muted hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        View All <IconArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}

export function QueueMetric({
  label,
  value,
  tone,
}: {
  label: string;
  value?: number;
  tone: string;
}) {
  return (
    <span>
      {label}{' '}
      <span className={cn('tnum font-semibold', tone)}>
        {value == null ? '—' : formatNumber(value)}
      </span>
    </span>
  );
}

function activityDot(status: string): string {
  if (status === 'completed') return 'bg-success';
  if (status === 'failed') return 'bg-danger';
  if (status === 'active') return 'bg-cyan';
  if (status === 'waiting') return 'bg-warning';
  return 'bg-accent';
}
