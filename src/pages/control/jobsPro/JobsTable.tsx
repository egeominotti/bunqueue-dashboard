import { Link } from 'react-router';
import { IconButton } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { IconEye, IconPlay } from '@/components/ui/icons';
import { NoQueuesYet } from '@/components/ui/NoQueuesYet';
import { Pagination } from '@/components/ui/Pagination';
import { SafeLink } from '@/components/ui/SafeLink';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { bq } from '@/lib/bq';
import type { JobFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { formatDateTime, formatDuration, formatShortId, jobDuration } from '@/lib/format';
import { actionGates } from '@/lib/jobActions';
import { JOBS_PAGE_SIZE, priorityLabel } from './model';

export function JobsTable({
  queue,
  rows,
  search,
  discoveryError,
  noQueues = false,
  selected,
  selectedVisible,
  allSelected,
  bulkBusy,
  busyIds,
  page,
  hasNext,
  onToggleAll,
  onToggle,
  onRun,
  onPage,
}: {
  queue: string;
  rows: JobFull[];
  search: string;
  discoveryError: boolean;
  /** Discovery succeeded and the broker has no queue yet. */
  noQueues?: boolean;
  selected: Set<string>;
  selectedVisible?: number;
  allSelected: boolean;
  bulkBusy: boolean;
  busyIds: Set<string>;
  page: number;
  hasNext: boolean;
  onToggleAll: () => void;
  onToggle: (id: string) => void;
  onRun: (job: JobFull, label: string, operation: () => Promise<unknown>) => void;
  onPage: (page: number) => void;
}) {
  const visibleSelectedCount =
    selectedVisible ?? rows.reduce((count, row) => count + (selected.has(row.id) ? 1 : 0), 0);
  const indeterminate = visibleSelectedCount > 0 && !allSelected;
  return (
    <>
      {queue && (
        <div className="mb-2 flex items-center gap-2 font-mono text-xs">
          <span className="text-faint">Jobs in queue</span>
          <SafeLink
            to={`/queues/${encodeURIComponent(queue)}`}
            className="rounded border border-line-cyan bg-surface-active px-2 py-0.5 text-xs font-semibold text-cyan transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
          >
            {queue}
          </SafeLink>
        </div>
      )}
      <div
        role="region"
        aria-label="Jobs table"
        // Scrollable content needs keyboard focus so arrow keys can reveal every column.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        className="overflow-x-auto rounded-lg border border-line bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
      >
        <table className="w-full font-mono text-xs">
          <thead>
            <tr className="border-b border-line bg-bg/50 text-left text-2xs uppercase tracking-wider text-faint">
              <th className="w-8 px-2 py-3 md:w-10 md:px-3">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(element) => {
                    if (element) element.indeterminate = indeterminate;
                  }}
                  aria-checked={indeterminate ? 'mixed' : allSelected}
                  onChange={onToggleAll}
                  aria-label="Select all jobs on page"
                  className="accent-accent"
                />
              </th>
              <th className="px-2 py-3 font-medium md:px-3">Job ID</th>
              <th className="px-2 py-3 font-medium md:px-3">Status</th>
              <th className="px-3 py-3 font-medium">Name</th>
              <th className="px-3 py-3 font-medium">Priority</th>
              <th className="px-3 py-3 text-right font-medium">Created</th>
              <th className="px-3 py-3 text-right font-medium">Duration</th>
              <th className="sticky right-0 z-10 bg-surface px-2 py-3 text-right font-medium md:static md:w-28 md:px-3">
                <span className="sr-only md:not-sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-12 text-center text-sm text-faint">
                  {search.trim() ? (
                    'No jobs on this page match your ID or name filter.'
                  ) : queue ? (
                    'No jobs found.'
                  ) : discoveryError ? (
                    'Queue discovery failed. Retry above.'
                  ) : noQueues ? (
                    <NoQueuesYet />
                  ) : (
                    'Select a queue.'
                  )}
                </td>
              </tr>
            ) : (
              rows.map((job) => {
                const priority = priorityLabel(job.priority);
                const gates = actionGates(job.state);
                const rowBusy = bulkBusy || busyIds.has(job.id);
                return (
                  <tr
                    key={job.id}
                    className={cn(
                      'border-b border-line/70 last:border-0 transition-colors',
                      selected.has(job.id) ? 'bg-surface-active/85' : 'hover:bg-surface-active/50'
                    )}
                  >
                    <td className="px-2 py-2.5 md:px-3">
                      <input
                        type="checkbox"
                        checked={selected.has(job.id)}
                        onChange={() => onToggle(job.id)}
                        aria-label={`Select job ${job.id}`}
                        className="accent-cyan"
                      />
                    </td>
                    <td className="px-2 py-1 font-mono text-xs text-cyan md:px-3">
                      <span className="inline-flex max-w-[18rem] items-center gap-1">
                        <SafeLink
                          to={`/job?id=${encodeURIComponent(job.id)}`}
                          title={job.id}
                          className="max-w-[14rem] truncate whitespace-nowrap rounded py-2.5 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          {formatShortId(job.id)}
                        </SafeLink>
                        {/* On a phone its place goes to the status: the ID opens a page that shows it. */}
                        <span className="hidden md:inline-flex">
                          <CopyButton value={job.id} />
                        </span>
                      </span>
                    </td>
                    <td className="px-2 py-3 md:px-3">
                      <StatusBadge status={String(job.state ?? 'waiting')} />
                    </td>
                    <td
                      className="max-w-[14rem] truncate whitespace-nowrap px-3 py-3 font-mono text-xs text-muted"
                      title={typeof job.name === 'string' ? job.name : 'default'}
                    >
                      {typeof job.name === 'string' ? job.name : 'default'}
                    </td>
                    <td className={cn('px-3 py-3 text-xs font-semibold', priority.className)}>
                      {priority.text}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right text-faint tnum">
                      {formatDateTime(job.createdAt)}
                    </td>
                    <td className="px-3 py-3 text-right tnum text-muted">
                      {formatDuration(
                        jobDuration(job.startedAt ?? undefined, job.completedAt ?? undefined)
                      )}
                    </td>
                    <td className="sticky right-0 z-10 bg-surface px-2 py-3 md:static md:px-3">
                      <div className="flex justify-end gap-1">
                        <Link
                          to={`/job?id=${encodeURIComponent(job.id)}`}
                          aria-label={`Inspect job ${job.id}`}
                          className="inline-flex size-[44px] shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:size-8"
                        >
                          <IconEye className="size-3.5" />
                        </Link>
                        {gates.promote && (
                          <IconButton
                            className="size-[44px] shrink-0 md:size-8"
                            aria-label="Promote job"
                            disabled={rowBusy}
                            onClick={() => onRun(job, 'Promote', () => bq.promoteJob(job.id))}
                          >
                            <IconPlay className="size-3.5" />
                          </IconButton>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <Pagination
        page={page}
        pageSize={JOBS_PAGE_SIZE}
        hasNext={hasNext}
        onPageChange={onPage}
        label="jobs"
      />
    </>
  );
}
