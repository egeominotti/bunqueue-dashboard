import { Link } from 'react-router';
import { IconButton } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { IconRefresh } from '@/components/ui/icons';
import type { DlqEntryFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { FLOW_BULK_RETRY_UNAVAILABLE } from '@/lib/flowMutationSafety';
import { formatDateTime, formatRelativeTime } from '@/lib/format';

export function DlqProTable({
  entries,
  expanded,
  onToggle,
}: {
  entries: DlqEntryFull[];
  expanded: Set<string>;
  onToggle: (key: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full font-mono text-xs">
          <thead>
            <tr className="border-b border-line bg-bg/50 text-left text-[0.714rem] uppercase tracking-wider text-faint">
              <th className="px-4 py-2.5 font-medium">Job ID</th>
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">Reason</th>
              <th className="px-4 py-2.5 font-medium">Error</th>
              <th className="px-4 py-2.5 text-right font-medium">Entered</th>
              <th className="w-16 px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const key = `${entry.job.id}-${entry.enteredAt}`;
              return (
                <tr
                  key={key}
                  className="border-b border-line/70 last:border-0 align-top transition-colors hover:bg-surface-active/55"
                >
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1">
                      <Link
                        to={`/job?id=${encodeURIComponent(entry.job.id)}`}
                        className="rounded font-mono text-xs text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
                      >
                        {entry.job.id}
                      </Link>
                      <CopyButton value={entry.job.id} />
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-muted">
                    <span
                      title={entry.job.name ?? 'default'}
                      className="block max-w-[12rem] truncate"
                    >
                      {entry.job.name ?? 'default'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded border border-danger/35 bg-danger/10 px-2 py-0.5 text-[0.786rem] text-danger">
                      {entry.reason}
                    </span>
                  </td>
                  <td className="max-w-md px-4 py-2.5 text-xs text-danger/90">
                    {entry.error ? (
                      <div>
                        <div className="flex items-start gap-1">
                          <button
                            type="button"
                            title={entry.error}
                            aria-expanded={expanded.has(key)}
                            onClick={() => onToggle(key)}
                            className={cn(
                              'block w-full rounded break-words text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan',
                              !expanded.has(key) && 'line-clamp-2'
                            )}
                          >
                            {entry.error}
                          </button>
                          {expanded.has(key) && <CopyButton value={entry.error} />}
                        </div>
                        {expanded.has(key) && entry.job.processedBy?.trim() && (
                          <div className="mt-1 text-[0.714rem] text-faint">
                            processed by{' '}
                            <span className="text-fg">{entry.job.processedBy.trim()}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td
                    className="px-4 py-2.5 text-right text-faint tnum"
                    title={formatDateTime(entry.enteredAt)}
                  >
                    {formatRelativeTime(entry.enteredAt)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <IconButton
                      aria-label="Retry unavailable"
                      disabled
                      title={FLOW_BULK_RETRY_UNAVAILABLE}
                    >
                      <IconRefresh className="size-3.5" />
                    </IconButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
