import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

export interface QueueTotals {
  waiting: number;
  prioritized: number;
  active: number;
  failed: number;
  paused: number;
}

/** Single framed 5-cell terminal telemetry strip for queue inventory totals. */
export function QueuesSummaryStrip({ totals }: { totals: QueueTotals }) {
  const cells = [
    ['Waiting', totals.waiting, totals.waiting ? 'text-cyan' : 'text-faint', ''],
    [
      'Prioritized',
      totals.prioritized,
      totals.prioritized ? 'text-orange-400 light:text-orange-700' : 'text-faint',
      '',
    ],
    [
      'Active',
      totals.active,
      totals.active ? 'text-blue-400 light:text-blue-700' : 'text-faint',
      '',
    ],
    ['Failed', totals.failed, totals.failed ? 'text-danger' : 'text-faint', ''],
    [
      'Paused',
      totals.paused,
      totals.paused ? 'text-warning' : 'text-faint',
      'col-span-2 md:col-span-1',
    ],
  ] as const;

  return (
    <div className="mb-3 grid grid-cols-2 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface md:grid-cols-5 md:divide-x md:divide-y-0">
      {cells.map(([label, val, tone, span]) => (
        <div key={label} className={cn('flex items-baseline justify-between px-3 py-2', span)}>
          <span className="text-[0.714rem] font-semibold uppercase tracking-wider text-faint">
            {label}
          </span>
          <span className={cn('text-sm font-bold tnum', tone)}>{formatNumber(val)}</span>
        </div>
      ))}
    </div>
  );
}
