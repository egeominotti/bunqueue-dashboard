import { IconButton } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { IconTrash } from '@/components/ui/icons';
import { SafeLink } from '@/components/ui/SafeLink';
import { SegmentedBar } from '@/components/ui/SegmentedBar';
import type { WorkerFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import {
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  formatShortId,
  formatUptime,
} from '@/lib/format';

export const STALE_EXPLAINER = 'No heartbeat recently — derived from lastSeen';
export type SortKey = 'failed' | 'lastSeen';
export interface Sort {
  key: SortKey;
  dir: 'asc' | 'desc';
}

export function WorkersTable({
  rows,
  sort,
  busyIds,
  onSort,
  onRemove,
}: {
  rows: WorkerFull[];
  sort: Sort | null;
  busyIds: Set<string>;
  onSort: (key: SortKey) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full font-mono text-xs">
          <thead>
            <tr className="whitespace-nowrap border-b border-line bg-bg/50 text-left text-2xs uppercase tracking-wider text-faint">
              <th className="py-2.5 pl-3 pr-2 font-medium">Worker</th>
              <th className="px-1.5 py-2.5 font-medium">Host / PID</th>
              <th className="px-1.5 py-2.5 font-medium">Queues</th>
              <th className="px-1.5 py-2.5 font-medium">Status</th>
              <th className="px-1.5 py-2.5 text-right font-medium">Slots</th>
              <th className="px-1.5 py-2.5 font-medium">Current Job</th>
              <th className="px-1.5 py-2.5 text-right font-medium">Active</th>
              <th className="px-1.5 py-2.5 text-right font-medium">Processed</th>
              <th
                aria-sort={
                  sort?.key === 'failed'
                    ? sort.dir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
                className="px-1.5 py-2.5 text-right font-medium"
              >
                <SortButton
                  label="Failed"
                  active={sort?.key === 'failed' ? sort.dir : null}
                  onClick={() => onSort('failed')}
                />
              </th>
              <th className="px-1.5 py-2.5 text-right font-medium">Uptime</th>
              <th
                aria-sort={
                  sort?.key === 'lastSeen'
                    ? sort.dir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
                className="px-1.5 py-2.5 text-right font-medium"
              >
                <SortButton
                  label="Last Seen"
                  active={sort?.key === 'lastSeen' ? sort.dir : null}
                  onClick={() => onSort('lastSeen')}
                />
              </th>
              <th className="w-10 px-1.5 py-2.5 text-right font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((worker) => (
              <tr
                key={worker.id}
                className="border-b border-line/70 last:border-0 transition-colors hover:bg-surface-active/60"
              >
                <td className="py-2.5 pl-3 pr-2">
                  <div className="font-semibold text-fg">{worker.name || 'worker'}</div>
                  <div className="flex items-center gap-1 text-xs text-faint">
                    <span className="max-w-24 truncate" title={worker.id}>
                      {worker.id}
                    </span>
                    <CopyButton value={worker.id} />
                  </div>
                </td>
                <td className="px-1.5 py-2.5 text-muted">
                  <div className="max-w-32 truncate text-fg" title={worker.hostname || undefined}>
                    {worker.hostname || '—'}
                  </div>
                  <div className="text-xs text-faint">PID {worker.pid}</div>
                </td>
                <td className="px-1.5 py-2.5">
                  {worker.queues.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {worker.queues.map((q) => (
                        <SafeLink
                          key={q}
                          to={`/queues/${encodeURIComponent(q)}`}
                          title={q}
                          className="block max-w-28 truncate whitespace-nowrap rounded border border-line bg-surface-2 px-1.5 py-0.5 text-xs text-cyan transition-colors hover:border-line-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
                        >
                          {q}
                        </SafeLink>
                      ))}
                    </div>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </td>
                <td className="px-1.5 py-2.5">
                  <span
                    title={worker.status === 'active' ? undefined : STALE_EXPLAINER}
                    className={cn(
                      'rounded border px-2 py-0.5 text-2xs font-semibold uppercase tracking-wide',
                      worker.status === 'active'
                        ? 'border-success/35 bg-success/10 text-success'
                        : 'border-warning/35 bg-warning/10 text-warning'
                    )}
                  >
                    {worker.status}
                  </span>
                </td>
                <td className="whitespace-nowrap px-1.5 py-2.5 text-right tnum text-muted">
                  <div>{formatNumber(worker.concurrency)}</div>
                  {worker.concurrency > 0 && (
                    <SegmentedBar
                      size="xs"
                      className="mt-1 ml-auto w-14"
                      total={worker.concurrency}
                      segments={[
                        {
                          key: 'busy',
                          value: worker.activeJobs,
                          colorClass:
                            worker.activeJobs >= worker.concurrency ? 'bg-warning' : 'bg-cyan',
                        },
                      ]}
                    />
                  )}
                </td>
                <td className="px-1.5 py-2.5">
                  {worker.currentJob ? (
                    <SafeLink
                      to={`/job?id=${encodeURIComponent(worker.currentJob)}`}
                      title={worker.currentJob}
                      className="block max-w-32 truncate whitespace-nowrap rounded text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
                    >
                      {formatShortId(worker.currentJob)}
                    </SafeLink>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </td>
                <td className="px-1.5 py-2.5 text-right tnum text-blue-400 light:text-blue-700">
                  {formatNumber(worker.activeJobs)}
                </td>
                <td className="px-1.5 py-2.5 text-right tnum text-success">
                  {formatNumber(worker.processedJobs)}
                </td>
                <td
                  className={cn(
                    'px-1.5 py-2.5 text-right tnum',
                    worker.failedJobs > 0 ? 'font-semibold text-danger' : 'text-faint'
                  )}
                >
                  {formatNumber(worker.failedJobs)}
                </td>
                <td className="whitespace-nowrap px-1.5 py-2.5 text-right tnum text-muted">
                  {formatUptime(worker.uptime / 1000)}
                </td>
                <td
                  className="whitespace-nowrap px-1.5 py-2.5 text-right text-faint tnum"
                  title={formatDateTime(worker.lastSeen)}
                >
                  {formatRelativeTime(worker.lastSeen)}
                </td>
                <td className="px-1.5 py-2.5">
                  <div className="flex justify-end">
                    {worker.status === 'stale' && worker.activeJobs === 0 ? (
                      <IconButton
                        aria-label={`Remove stale registry record for worker ${worker.id}`}
                        title="Registry cleanup only — does not stop the worker process"
                        disabled={busyIds.has(worker.id)}
                        onClick={() => onRemove(worker.id)}
                      >
                        <IconTrash className="size-3.5" />
                      </IconButton>
                    ) : (
                      <span
                        className="text-faint"
                        title={
                          worker.status === 'stale'
                            ? 'Registry cleanup is blocked while active jobs are reported'
                            : 'Only stale, idle registry records can be removed'
                        }
                      >
                        —
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SortButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: 'asc' | 'desc' | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Sort by ${label}`}
      className={cn(
        'inline-flex items-center gap-1 rounded uppercase tracking-wider transition-colors hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan',
        active ? 'text-cyan' : 'text-faint'
      )}
    >
      {label}
      <span aria-hidden="true">{active === 'desc' ? '▼' : active === 'asc' ? '▲' : ''}</span>
    </button>
  );
}
