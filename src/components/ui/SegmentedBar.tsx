import { memo } from 'react';
import { cn } from '@/lib/cn';

export interface BarSegment {
  key: string;
  value: number;
  colorClass: string;
  label?: string;
}

/**
 * Flush, borderless chunky terminal block bar with a fine braille stipple
 * empty track (`░░░░░░`), matching `bunqueue top`'s Heap and Queue LOAD bars.
 */
export const SegmentedBar = memo(function SegmentedBar({
  segments,
  total,
  size = 'sm',
  widthClass = 'w-full',
  ariaLabel,
  className,
}: {
  segments: readonly BarSegment[];
  /** Explicit denominator (e.g. heapTotal or max queue load). Defaults to sum of segments. */
  total?: number;
  size?: 'xs' | 'sm' | 'md';
  /** Width utility (kept separate from `className` so custom widths never collide with `w-full`). */
  widthClass?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const sum = segments.reduce(
    (acc, s) => acc + (Number.isFinite(s.value) && s.value > 0 ? s.value : 0),
    0
  );
  const denom = total != null && Number.isFinite(total) && total > 0 ? Math.max(total, sum) : sum;
  const heightClass = size === 'xs' ? 'h-2.5' : size === 'md' ? 'h-3.5' : 'h-3';

  return (
    <div
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      className={cn(
        'cyber-stipple relative flex overflow-hidden rounded-[1px]',
        widthClass,
        heightClass,
        className
      )}
    >
      {denom > 0 &&
        segments.map((seg) => {
          const safeVal = Number.isFinite(seg.value) && seg.value > 0 ? seg.value : 0;
          if (safeVal === 0) return null;
          const pct = Math.min(100, (safeVal / denom) * 100);
          return (
            <span
              key={seg.key}
              title={seg.label ? `${seg.label}: ${safeVal}` : undefined}
              className={cn('h-full shrink-0 transition-[width] duration-200', seg.colorClass)}
              style={{ width: `${pct.toFixed(2)}%` }}
            />
          );
        })}
    </div>
  );
});
