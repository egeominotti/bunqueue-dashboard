import { useCallback } from 'react';
import { Link, useNavigate } from 'react-router';
import { Card } from '@/components/ui/Card';
import { IconArrowRight } from '@/components/ui/icons';
import { NoQueuesYet } from '@/components/ui/NoQueuesYet';
import { type BarSegment, SegmentedBar } from '@/components/ui/SegmentedBar';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { useCyberListNav } from '@/lib/useCyberListNav';
import type { QueueHealth } from './model';

function healthSegments(c: QueueHealth['counts']): BarSegment[] {
  return [
    { key: 'a', value: c?.active ?? 0, colorClass: 'bg-success', label: 'Active' },
    {
      key: 'w',
      value: (c?.waiting ?? 0) + (c?.prioritized ?? 0),
      colorClass: 'bg-cyan',
      label: 'Ready',
    },
    { key: 'd', value: c?.delayed ?? 0, colorClass: 'bg-amber-400', label: 'Delayed' },
    { key: 'f', value: c?.failed ?? 0, colorClass: 'bg-danger', label: 'Failed' },
  ];
}

export function OverviewQueueTable({
  details,
  total = details.length,
}: {
  details: readonly QueueHealth[];
  /** All queues on the server; the table shows only the busiest subset. */
  total?: number;
}) {
  const navigate = useNavigate();
  const inspect = useCallback(
    (q: QueueHealth) => void navigate(`/queues/${encodeURIComponent(q.name)}`),
    [navigate]
  );
  const openDlq = useCallback(
    (q: QueueHealth) => void navigate(`/dlq?queue=${encodeURIComponent(q.name)}`),
    [navigate]
  );
  const { selectedIdx, selected, setSelectedIdx } = useCyberListNav({
    items: details,
    onInspect: inspect,
    onSecondary: openDlq,
  });

  const maxLoad = details.reduce((max, q) => {
    const load =
      (q.counts?.waiting ?? 0) +
      (q.counts?.prioritized ?? 0) +
      (q.counts?.active ?? 0) +
      (q.counts?.delayed ?? 0) +
      (q.counts?.failed ?? 0);
    return load > max ? load : max;
  }, 1);

  return (
    <div className="mt-3.5">
      <Card padded={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/60 px-3.5 py-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xs font-bold text-fg">Queues</h2>
            {details.length > 0 && (
              <span className="hidden text-[0.786rem] text-faint sm:inline tnum">
                {total > details.length ? `busiest ${details.length} of ${total} · ` : ''}
                {selectedIdx + 1}/{details.length} · double-click or Enter to inspect
              </span>
            )}
          </div>
          <Link
            to="/queues"
            className="inline-flex items-center gap-1 rounded-sm text-[0.786rem] text-muted transition-colors hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {total > details.length ? `View all ${total}` : 'View All'}{' '}
            <IconArrowRight className="size-3" />
          </Link>
        </div>

        {details.length === 0 ? (
          <p className="py-6 text-center text-xs text-faint">
            <NoQueuesYet />
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-left text-[0.714rem] uppercase tracking-wider text-faint">
                  <th className="px-2.5 py-2 font-medium sm:px-3.5">Queue</th>
                  <th className="px-2 py-2 font-medium sm:px-3">State</th>
                  <th className="px-2 py-2 text-right font-medium sm:px-3">Wait</th>
                  <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Prio</th>
                  <th className="px-2 py-2 text-right font-medium sm:px-3">Active</th>
                  <th className="hidden px-3 py-2 text-right font-medium md:table-cell">Done</th>
                  <th className="px-2 py-2 text-right font-medium sm:px-3">Failed</th>
                  <th className="w-24 px-2.5 py-2 font-medium sm:w-32 sm:px-3.5">Load</th>
                </tr>
              </thead>
              <tbody>
                {details.map((qd, idx) => {
                  const isSelected = idx === selectedIdx;
                  const c = qd.counts;
                  return (
                    <tr
                      key={qd.name}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onDoubleClick={() => inspect(qd)}
                      className={cn(
                        'border-b border-line/60 last:border-0 transition-colors',
                        isSelected ? 'bg-surface-active' : 'hover:bg-surface-2/40'
                      )}
                    >
                      <td className="px-2.5 py-1.5 sm:px-3.5">
                        {/* A capped name cell keeps long queue names from pushing the counts off-screen. */}
                        <div className="flex max-w-[11rem] items-center gap-1.5 sm:max-w-[16rem] lg:max-w-[22rem]">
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
                            to={`/queues/${encodeURIComponent(qd.name)}`}
                            title={qd.name}
                            className={cn(
                              'min-w-0 truncate rounded-sm font-semibold transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                              isSelected ? 'text-cyan' : 'text-fg hover:text-cyan'
                            )}
                          >
                            {qd.name}
                          </Link>
                        </div>
                      </td>
                      <td className="px-2 py-1.5 sm:px-3">
                        <span
                          className={cn(
                            'text-[0.786rem] font-semibold uppercase tracking-wide',
                            qd.paused ? 'text-orange-400 light:text-orange-700' : 'text-success'
                          )}
                        >
                          {qd.paused ? 'PAUSED' : 'RUNNING'}
                        </span>
                      </td>
                      <td
                        className={cn(
                          'px-2 py-1.5 text-right tnum sm:px-3',
                          (c?.waiting ?? 0) > 0 ? 'text-fg' : 'text-faint/60'
                        )}
                      >
                        {c ? formatNumber(c.waiting) : '—'}
                      </td>
                      <td
                        className={cn(
                          'hidden px-3 py-1.5 text-right tnum sm:table-cell',
                          (c?.prioritized ?? 0) > 0
                            ? 'text-orange-400 light:text-orange-700'
                            : 'text-faint/60'
                        )}
                      >
                        {c ? formatNumber(c.prioritized) : '—'}
                      </td>
                      <td
                        className={cn(
                          'px-2 py-1.5 text-right tnum sm:px-3',
                          (c?.active ?? 0) > 0
                            ? 'font-semibold text-blue-400 light:text-blue-700'
                            : 'text-faint/60'
                        )}
                      >
                        {c ? formatNumber(c.active) : '—'}
                      </td>
                      <td
                        className={cn(
                          'hidden px-3 py-1.5 text-right tnum md:table-cell',
                          (c?.completed ?? 0) > 0 ? 'text-muted' : 'text-faint/60'
                        )}
                      >
                        {c ? formatNumber(c.completed) : '—'}
                      </td>
                      <td
                        className={cn(
                          'px-2 py-1.5 text-right tnum sm:px-3',
                          (c?.failed ?? 0) > 0 ? 'font-bold text-danger' : 'text-faint/60'
                        )}
                      >
                        {c ? formatNumber(c.failed) : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 sm:px-3.5">
                        <SegmentedBar size="sm" total={maxLoad} segments={healthSegments(c)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {selected && (
          <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-2/60 px-3.5 py-1.5 text-[0.786rem]">
            <div className="flex min-w-0 items-center gap-3 overflow-hidden">
              <span className="truncate font-bold text-cyan">{selected.name}</span>
              <SegmentedBar
                size="sm"
                widthClass="hidden w-28 shrink-0 sm:flex"
                total={maxLoad}
                segments={healthSegments(selected.counts)}
              />
              <span className="shrink-0 text-muted tnum">
                W:{formatNumber(selected.counts?.waiting ?? 0)} A:
                <span
                  className={
                    (selected.counts?.active ?? 0) > 0 ? 'font-semibold text-success' : 'text-faint'
                  }
                >
                  {formatNumber(selected.counts?.active ?? 0)}
                </span>{' '}
                D:{formatNumber(selected.counts?.delayed ?? 0)} F:
                <span
                  className={
                    (selected.counts?.failed ?? 0) > 0 ? 'font-bold text-danger' : 'text-faint'
                  }
                >
                  {formatNumber(selected.counts?.failed ?? 0)}
                </span>
              </span>
            </div>
            <div className="hidden shrink-0 items-center gap-3 text-faint sm:flex">
              <span>Enter inspect</span>
              <span>d DLQ</span>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
