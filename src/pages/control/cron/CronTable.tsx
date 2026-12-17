import { Link, useInRouterContext } from 'react-router';
import { IconButton } from '@/components/ui/Button';
import { IconTrash } from '@/components/ui/icons';
import { Pagination } from '@/components/ui/Pagination';
import type { CronFull } from '@/lib/bqTypes';
import { formatDateTime, formatNumber } from '@/lib/format';

export const CRON_PAGE_SIZE = 15;

/** A cron past its `endDate` keeps its row but the broker clamps `nextRun` to 0. */
/** True when the broker reports no next run because the schedule's end date has passed. */
export function cronEnded(
  cron: { nextRun?: number | null; endDate?: number | null },
  now = Date.now()
): boolean {
  return (cron.nextRun ?? 0) <= 0 && typeof cron.endDate === 'number' && cron.endDate <= now;
}

export function cronWindow(cron: CronFull): string | null {
  const from = typeof cron.startDate === 'number' ? `from ${formatDateTime(cron.startDate)}` : '';
  const until = typeof cron.endDate === 'number' ? `until ${formatDateTime(cron.endDate)}` : '';
  return from || until ? [from, until].filter(Boolean).join(' ') : null;
}

function CronQueueLink({ queue }: { queue: string }) {
  const inRouter = useInRouterContext();
  const href = `/queues/${encodeURIComponent(queue)}`;
  const className = 'font-mono text-xs text-cyan hover:underline';
  return inRouter ? (
    <Link to={href} className={className}>
      {queue}
    </Link>
  ) : (
    <a href={href} className={className}>
      {queue}
    </a>
  );
}

export function CronTable({
  crons,
  page,
  removing,
  onPageChange,
  onRemove,
}: {
  crons: CronFull[];
  page: number;
  removing: ReadonlySet<string>;
  onPageChange: (page: number) => void;
  onRemove: (name: string) => void;
}) {
  const visible = crons.slice(page * CRON_PAGE_SIZE, page * CRON_PAGE_SIZE + CRON_PAGE_SIZE);
  return (
    <>
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full font-mono text-xs">
            <thead>
              <tr className="border-b border-line bg-bg/50 text-left text-[0.714rem] uppercase tracking-wider text-faint">
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Name
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Queue
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Job name
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Schedule
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Timezone
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Priority
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Next Run
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Runs
                </th>
                <th scope="col" className="w-12 px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {visible.map((cron) => (
                <tr
                  key={cron.name}
                  className="border-b border-line/70 last:border-0 transition-colors hover:bg-surface-active/55"
                >
                  <td className="px-4 py-2.5 font-semibold text-fg">{cron.name}</td>
                  <td className="px-4 py-2.5">
                    <CronQueueLink queue={cron.queue} />
                  </td>
                  <td className="px-4 py-2.5 text-muted">{cron.jobName ?? 'default'}</td>
                  <td className="px-4 py-2.5 text-warning">
                    {cron.schedule || (cron.repeatEvery ? `every ${cron.repeatEvery}ms` : '—')}
                    {cronWindow(cron) && (
                      <span className="block text-[0.714rem] text-faint">{cronWindow(cron)}</span>
                    )}
                    {cron.schedulerKey && (
                      <span className="block text-[0.714rem] text-faint">
                        key {cron.schedulerKey}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-muted">{cron.timezone || '—'}</td>
                  <td className="px-4 py-2.5 text-right tnum text-muted">
                    {cron.priority != null ? formatNumber(cron.priority) : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-faint tnum">
                    {cron.nextRun > 0 ? (
                      formatDateTime(cron.nextRun)
                    ) : cronEnded(cron) ? (
                      <span className="text-muted">Ended</span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right tnum text-success">
                    {cron.maxLimit != null
                      ? `${formatNumber(cron.executions)} / ${formatNumber(cron.maxLimit)}`
                      : formatNumber(cron.executions)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <IconButton
                      aria-label={`Delete cron ${cron.name}`}
                      disabled={removing.has(cron.name)}
                      onClick={() => onRemove(cron.name)}
                    >
                      <IconTrash className="size-3.5" />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Pagination
        page={page}
        pageSize={CRON_PAGE_SIZE}
        total={crons.length}
        onPageChange={onPageChange}
        label="crons"
      />
    </>
  );
}
