import { memo, type PointerEvent, useId, useState } from 'react';
import { cn } from '@/lib/cn';

export interface DotMatrixSparklineProps {
  points: readonly number[];
  /** Fixed number of horizontal dot columns to render. */
  columns?: number;
  /** Number of vertical dot rows per column. */
  rows?: number;
  height?: number;
  ariaLabel?: string;
  formatValue?: (v: number) => string;
  className?: string;
}

function bandColor(rowFromBottom: number, totalRows: number): string {
  const ratio = rowFromBottom / Math.max(1, totalRows - 1);
  if (ratio >= 0.78) return 'var(--spark-3)';
  if (ratio >= 0.56) return 'var(--spark-2)';
  if (ratio >= 0.28) return 'var(--spark-1)';
  return 'var(--spark-0)';
}

function clampNonNeg(v: number): number {
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/**
 * Pure-SVG fixed-aspect micro-pixel dot-matrix visualizer matching `bunqueue top`'s
 * THROUGHPUT chart. Preserves 1:1 square pixels across the full panel width.
 */
export const DotMatrixSparkline = memo(function DotMatrixSparkline({
  points,
  columns = 58,
  rows = 11,
  height = 66,
  ariaLabel = 'throughput dot-matrix chart',
  formatValue = (v) => `${v.toFixed(1)}/s`,
  className,
}: DotMatrixSparklineProps) {
  const descId = useId().replace(/:/g, '');
  const [hoverCol, setHoverCol] = useState<number | null>(null);

  const safeCols = Math.max(4, columns);
  const safeRows = Math.max(4, rows);
  const sliced = points.slice(-safeCols).map(clampNonNeg);
  const padCount = Math.max(0, safeCols - sliced.length);
  const cols = Array.from({ length: safeCols }, (_, i) => ({
    id: `c${i}`,
    index: i,
    val: i < padCount ? null : sliced[i - padCount],
  }));
  const rowSlots = Array.from({ length: safeRows }, (_, r) => ({
    id: `r${r}`,
    index: r,
    fromBottom: safeRows - 1 - r,
  }));

  let maxVal = 0;
  for (const v of sliced) {
    if (v > maxVal) maxVal = v;
  }
  const scaleMax = maxVal > 0 ? maxVal * 1.05 : 1;
  const latest = sliced.length > 0 ? sliced[sliced.length - 1] : 0;

  // Square 3x3 micro-pixels tuned so ~58 columns span a wide telemetry panel cleanly.
  const dot = 3;
  const stepX = 5.5;
  const stepY = 5.2;
  const vbW = (safeCols - 1) * stepX + dot;
  const vbH = (safeRows - 1) * stepY + dot;

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scale = Math.min(rect.width / vbW, rect.height / vbH);
    const drawnW = vbW * scale;
    const offsetX = (rect.width - drawnW) / 2;
    const relX = (event.clientX - rect.left - offsetX) / Math.max(1, drawnW);
    if (relX < 0 || relX > 1) {
      setHoverCol(null);
      return;
    }
    setHoverCol(Math.min(safeCols - 1, Math.floor(relX * safeCols)));
  };

  const activeValue = hoverCol != null ? (cols[hoverCol]?.val ?? null) : null;

  return (
    <div className={cn('relative w-full overflow-hidden', className)}>
      <svg
        viewBox={`0 0 ${vbW} ${vbH}`}
        preserveAspectRatio="xMidYMid meet"
        className="block w-full"
        style={{ height }}
        role="img"
        aria-label={ariaLabel}
        aria-describedby={descId}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHoverCol(null)}
      >
        {cols.map((col) => {
          const x = col.index * stepX;
          const litRows =
            col.val == null
              ? 0
              : col.val === 0
                ? 1
                : Math.max(2, Math.min(safeRows, Math.round((col.val / scaleMax) * safeRows)));
          const isHovered = hoverCol === col.index && col.val != null;

          return (
            <g key={col.id}>
              {rowSlots.map((slot) => {
                const lit = slot.fromBottom < litRows;
                const y = slot.index * stepY;
                if (!lit) {
                  if (slot.fromBottom !== 0) return null;
                  return (
                    <rect
                      key={slot.id}
                      x={x}
                      y={y}
                      width={dot}
                      height={dot}
                      rx={0.5}
                      fill="var(--line-strong)"
                      opacity={0.32}
                    />
                  );
                }
                return (
                  <rect
                    key={slot.id}
                    x={x}
                    y={y}
                    width={dot}
                    height={dot}
                    rx={0.5}
                    fill={
                      col.val === 0 ? 'var(--line-strong)' : bandColor(slot.fromBottom, safeRows)
                    }
                    opacity={isHovered ? 1 : 0.94}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>
      {activeValue != null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 rounded-sm border border-line-cyan bg-surface px-1.5 py-0.5 text-[0.714rem] font-semibold text-cyan tnum"
        >
          {formatValue(activeValue)}
        </span>
      )}
      <p id={descId} className="sr-only">
        {sliced.length > 0
          ? `latest ${formatValue(latest)}, peak ${formatValue(maxVal)}`
          : 'no samples yet'}
      </p>
    </div>
  );
});
