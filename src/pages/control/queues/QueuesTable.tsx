import { useCallback } from 'react';
import { Link, useNavigate } from 'react-router';
import { IconButton } from '@/components/ui/Button';
import { IconArrowRight, IconPause, IconPlay } from '@/components/ui/icons';
import { NoQueuesYet } from '@/components/ui/NoQueuesYet';
import { type BarSegment, SegmentedBar } from '@/components/ui/SegmentedBar';
import type { QueueSummaryFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { useCyberListNav } from '@/lib/useCyberListNav';

export const SORT_COLS = [
  ['waiting', 'Waiting'],
  ['prioritized', 'Prioritized'],
  ['active', 'Active'],
  ['completed', 'Completed'],
  ['failed', 'Failed'],
  ['delayed', 'Delayed'],
] as const;
export type QueueSortKey = (typeof SORT_COLS)[number][0];

function queueLoadSegments(counts: QueueSummaryFull['counts']): BarSegment[] {
  return [
    { key: 'a', value: counts.active, colorClass: 'bg-success', label: 'Active' },
    { key: 'w', value: counts.waiting + counts.prioritized, colorClass: 'bg-cyan', label: 'Ready' },
    { key: 'd', value: counts.delayed, colorClass: 'bg-amber-400', label: 'Delayed' },
    { key: 'f', value: counts.failed, colorClass: 'bg-danger', label: 'Failed' },
  ];
}

export function QueuesTable({
  rows,
  hasData,
  error,
  search,
  sortCol,
  sortDir,
  bulkBusy,
  busy,
  onSort,
  onToggle,
}: {
  rows: QueueSummaryFull[];
  hasData: boolean;
  error: Error | null;
  search: string;
  sortCol: QueueSortKey | null;
  sortDir: 'desc' | 'asc';
  bulkBusy: boolean;
  busy: Set<string>;
  onSort: (key: QueueSortKey) => void;
  onToggle: (queue: QueueSummaryFull) => void;
}) {
  const navigate = useNavigate();
  const inspect = useCallback(
    (q: QueueSummaryFull) => void navigate(`/queues/${encodeURIComponent(q.name)}`),
    [navigate]
  );
  const openDlq = useCallback(
    (q: QueueSummaryFull) => void navigate(`/dlq?queue=${encodeURIComponent(q.name)}`),
    [navigate]
  );
  const { selectedIdx, selected, setSelectedIdx } = useCyberListNav({
    items: rows,
    onInspect: inspect,
    onSecondary: openDlq,
  });

  const maxLoad = rows.reduce((max, q) => {
    const load =
      q.counts.waiting +
      q.counts.prioritized +
      q.counts.active +
      q.counts.delayed +
      q.counts.failed;
    return load > max ? load : max;
  }, 1);

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/60 px-3.5 py-2 text-[0.786rem]">
        <span className="font-bold text-fg">Registry</span>
        {rows.length > 0 && (
          <span className="text-faint tnum">
            {selectedIdx + 1}/{rows.length} · double-click or Enter to inspect
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line text-left text-[0.714rem] uppercase tracking-wider text-faint">
              <th className="px-3.5 py-2 font-medium">Queue</th>
              <th className="px-3 py-2 font-medium">State</th>
              {SORT_COLS.map(([key, label]) => (
                <th
                  key={key}
                  aria-sort={
                    sortCol === key ? (sortDir === 'desc' ? 'descending' : 'ascending') : undefined
                  }
                  className="whitespace-nowrap px-2.5 py-2 text-right font-medium"
                >
                  <button
                    type="button"
                    onClick={() => onSort(key)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-sm uppercase tracking-wider transition-colors hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                      sortCol === key ? 'text-cyan' : 'text-faint'
                    )}
                  >
                    {label}
                    {sortCol === key && (
                      <span aria-hidden="true">{sortDir === 'desc' ? '▼' : '▲'}</span>
                    )}
                  </button>
                </th>
              ))}
              <th className="w-24 px-2.5 py-2 font-medium">Load</th>
              <th className="w-20 px-3.5 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!hasData && error ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-xs text-warning">
                  Could not load queues — {error.message}. Retry above.
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-xs text-faint">
                  {search ? 'No queues match your search.' : <NoQueuesYet />}
                </td>
              </tr>
            ) : (
              rows.map((queue, idx) => {
                const rowBusy = bulkBusy || busy.has(queue.name);
                const isSelected = idx === selectedIdx;
                const c = queue.counts;
                return (
                  <tr
                    key={queue.name}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onDoubleClick={() => inspect(queue)}
                    className={cn(
                      'group border-b border-line/60 last:border-0 transition-colors',
                      isSelected ? 'bg-surface-active' : 'hover:bg-surface-2/40'
                    )}
                  >
                    <td className="px-3.5 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={cn(
                            'text-[0.714rem]',
                            isSelected ? 'text-cyan' : 'text-transparent'
                          )}
                        >
                          ▸
                        </span>
                        <Link
                          to={`/queues/${encodeURIComponent(queue.name)}`}
                          className={cn(
                            'truncate rounded-sm font-semibold transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                            isSelected ? 'text-cyan' : 'text-fg hover:text-cyan'
                          )}
                        >
                          {queue.name}
                        </Link>
                      </div>
                    </td>
                    <td className="px-3 py-1.5">
                      <span
                        className={cn(
                          'text-[0.786rem] font-semibold uppercase tracking-wide',
                          queue.paused ? 'text-orange-400 light:text-orange-700' : 'text-success'
                        )}
                      >
                        {queue.paused ? 'PAUSED' : 'RUNNING'}
                      </span>
                    </td>
                    <td
                      className={cn(
                        'px-2.5 py-1.5 text-right tnum',
                        c.waiting > 0 ? 'text-fg' : 'text-faint/60'
                      )}
                    >
                      {formatNumber(c.waiting)}
                    </td>
                    <td
                      className={cn(
                        'px-2.5 py-1.5 text-right tnum',
                        c.prioritized > 0
                          ? 'text-orange-400 light:text-orange-700'
                          : 'text-faint/60'
                      )}
                    >
                      {formatNumber(c.prioritized)}
                    </td>
                    <td
                      className={cn(
                        'px-2.5 py-1.5 text-right tnum',
                        c.active > 0
                          ? 'font-semibold text-blue-400 light:text-blue-700'
                          : 'text-faint/60'
                      )}
                    >
                      {formatNumber(c.active)}
                    </td>
                    <td
                      className={cn(
                        'px-2.5 py-1.5 text-right tnum',
                        c.completed > 0 ? 'text-muted' : 'text-faint/60'
                      )}
                    >
                      {formatNumber(c.completed)}
                    </td>
                    <td
                      className={cn(
                        'px-2.5 py-1.5 text-right tnum',
                        c.failed > 0 ? 'font-bold text-danger' : 'text-faint/60'
                      )}
                    >
                      {formatNumber(c.failed)}
                    </td>
                    <td
                      className={cn(
                        'px-2.5 py-1.5 text-right tnum',
                        c.delayed > 0 ? 'text-warning' : 'text-faint/60'
                      )}
                    >
                      {formatNumber(c.delayed)}
                    </td>
                    <td className="px-2.5 py-1.5">
                      <SegmentedBar size="sm" total={maxLoad} segments={queueLoadSegments(c)} />
                    </td>
                    <td className="px-3.5 py-1.5">
                      <div className="flex items-center justify-end gap-1">
                        <IconButton
                          aria-label={`${queue.paused ? 'Resume' : 'Pause'} queue ${queue.name}`}
                          disabled={rowBusy}
                          onClick={(event) => {
                            event.stopPropagation();
                            onToggle(queue);
                          }}
                        >
                          {queue.paused ? (
                            <IconPlay className="size-3.5 text-success" />
                          ) : (
                            <IconPause className="size-3.5 text-warning" />
                          )}
                        </IconButton>
                        <IconArrowRight className="size-3.5 text-cyan opacity-0 transition-opacity group-hover:opacity-100" />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-2/60 px-3.5 py-1.5 text-[0.786rem]">
          <div className="flex min-w-0 items-center gap-3 overflow-hidden">
            <span className="truncate font-bold text-cyan">{selected.name}</span>
            <SegmentedBar
              size="sm"
              widthClass="hidden w-28 shrink-0 sm:flex"
              total={maxLoad}
              segments={queueLoadSegments(selected.counts)}
            />
            <span className="shrink-0 text-muted tnum">
              W:{formatNumber(selected.counts.waiting)} A:
              <span
                className={selected.counts.active > 0 ? 'font-semibold text-success' : 'text-faint'}
              >
                {formatNumber(selected.counts.active)}
              </span>{' '}
              D:{formatNumber(selected.counts.delayed)} F:
              <span className={selected.counts.failed ? 'font-bold text-danger' : 'text-faint'}>
                {formatNumber(selected.counts.failed)}
              </span>
            </span>
          </div>
          <div className="hidden shrink-0 items-center gap-3 text-faint sm:flex">
            <span>Enter inspect</span>
            <span>d DLQ</span>
          </div>
        </div>
      )}
    </div>
  );
}
