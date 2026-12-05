import { type CSSProperties, memo, type PointerEvent, useId, useState } from 'react';

export interface ChartSeries {
  label: string;
  /** CSS color (hex or var). */
  color: string;
  points: number[];
  /** Fill an area gradient under the line. */
  area?: boolean;
}

export interface AreaChartProps {
  series: ChartSeries[];
  height?: number;
  xLabels?: string[];
  ariaLabel?: string;
  /** Format y-scale labels and the accessible summary (defaults to plain numbers). */
  formatValue?: (v: number) => string;
}

function clampNonNegative(v: number): number {
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function sameSeries(prev: ChartSeries[], next: ChartSeries[]): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    if (
      prev[i].label !== next[i].label ||
      prev[i].color !== next[i].color ||
      prev[i].area !== next[i].area ||
      prev[i].points !== next[i].points
    ) {
      return false;
    }
  }
  return true;
}

function sameLabels(prev?: string[], next?: string[]): boolean {
  if (prev === next) return true;
  if (!prev || !next || prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    if (prev[i] !== next[i]) return false;
  }
  return true;
}

function areAreaChartPropsEqual(prev: AreaChartProps, next: AreaChartProps): boolean {
  return (
    prev.height === next.height &&
    prev.ariaLabel === next.ariaLabel &&
    prev.formatValue === next.formatValue &&
    sameLabels(prev.xLabels, next.xLabels) &&
    sameSeries(prev.series, next.series)
  );
}

function hoverLabelFor(index: number, maxLen: number, xLabels?: string[]): string {
  if (xLabels && xLabels.length > 0) {
    if (xLabels.length === maxLen) return xLabels[index] ?? `#${index + 1}`;
    if (xLabels.length > 1 && maxLen > 1) {
      const mapped = Math.round((index / (maxLen - 1)) * (xLabels.length - 1));
      return xLabels[mapped] ?? `#${index + 1}`;
    }
    return xLabels[0];
  }
  return `#${index + 1}`;
}

function readoutStyle(hoverPct: number): CSSProperties {
  if (hoverPct < 25) return { left: '4px' };
  if (hoverPct > 75) return { right: '4px' };
  return { left: `${hoverPct}%`, transform: 'translateX(-50%)' };
}

/**
 * Lightweight multi-series line/area chart (pure SVG, no dependency).
 * Renders a rolling window; x maps left→right over the point count.
 */
export const AreaChart = memo(function AreaChart({
  series,
  height = 180,
  xLabels,
  ariaLabel = 'throughput chart',
  formatValue,
}: AreaChartProps) {
  const gid = useId().replace(/:/g, '');
  const descId = `${gid}-desc`;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 600;
  const H = height;
  const padY = 10;

  let maxLen = 1;
  let dataMax = 0;
  let first: ChartSeries | undefined;
  for (let si = 0; si < series.length; si += 1) {
    const s = series[si];
    const len = s.points.length;
    if (len > 0 && !first) first = s;
    if (len > maxLen) maxLen = len;
    for (let pi = 0; pi < len; pi += 1) {
      const v = clampNonNegative(s.points[pi]);
      if (v > dataMax) dataMax = v;
    }
  }
  const scaleMax = Math.max(1, dataMax);

  const fx = (i: number) => (maxLen <= 1 ? 0 : (i / (maxLen - 1)) * W).toFixed(1);
  const fy = (v: number) =>
    (H - padY - (clampNonNegative(v) / scaleMax) * (H - padY * 2)).toFixed(1);

  const gridYs = [0, 0.25, 0.5, 0.75, 1].map((f) => padY + f * (H - padY * 2));

  const fmt = formatValue ?? ((v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1)));
  const hasData = first !== undefined;
  // Latest value of the first (primary) series, for the accessible summary.
  const latest = first ? clampNonNegative(first.points[first.points.length - 1]) : 0;
  const activeIdx = hoverIdx !== null && hasData ? Math.min(hoverIdx, maxLen - 1) : null;
  const hoverX = activeIdx === null ? 0 : maxLen <= 1 ? W / 2 : (activeIdx / (maxLen - 1)) * W;
  const hoverPct = activeIdx === null ? 0 : maxLen <= 1 ? 50 : (activeIdx / (maxLen - 1)) * 100;

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!hasData) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    setHoverIdx(maxLen <= 1 ? 0 : Math.round(ratio * (maxLen - 1)));
  };

  return (
    <div className="w-full">
      {/* Relative wrapper covers the svg only, so the y-scale labels align with
          the gridlines (viewBox height == rendered height; y maps 1:1). */}
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block w-full"
          style={{ height }}
          role="img"
          aria-label={ariaLabel}
          aria-describedby={descId}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHoverIdx(null)}
        >
          <defs>
            {series.map((s, si) => (
              <linearGradient key={s.label} id={`${gid}-g${si}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.14" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>

          {gridYs.map((gy) => (
            <line key={gy} x1="0" y1={gy} x2={W} y2={gy} stroke="var(--line)" strokeWidth="1" />
          ))}

          {series.map((s, si) => {
            if (s.points.length === 0) return null;
            // One point has no extent — draw it as a flat line across the full
            // width instead of an invisible zero-length path.
            const y0 = fy(s.points[0]);
            const line =
              s.points.length === 1
                ? `M0.0,${y0} L${W.toFixed(1)},${y0}`
                : s.points.map((v, i) => `${i === 0 ? 'M' : 'L'}${fx(i)},${fy(v)}`).join(' ');
            const area =
              s.points.length === 1
                ? `${line} L${W.toFixed(1)},${H} L0.0,${H} Z`
                : `${line} L${fx(s.points.length - 1)},${H} L${fx(0)},${H} Z`;
            return (
              <g key={s.label}>
                {s.area && <path d={area} fill={`url(#${gid}-g${si})`} />}
                <path
                  d={line}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}

          {activeIdx !== null && (
            <>
              <line
                x1={hoverX}
                y1={padY}
                x2={hoverX}
                y2={H - padY}
                stroke="var(--line-strong)"
                strokeWidth="1"
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
              {series.map((s) => {
                if (activeIdx >= s.points.length) return null;
                return (
                  <circle
                    key={s.label}
                    cx={hoverX}
                    cy={fy(s.points[activeIdx])}
                    r="3.5"
                    fill={s.color}
                    stroke="var(--surface)"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
            </>
          )}
        </svg>
        {activeIdx !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 z-10 flex max-w-[calc(100%-8px)] flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded border border-line-cyan bg-surface/95 px-2 py-1 font-mono text-[0.714rem] text-fg shadow-md backdrop-blur tnum"
            style={readoutStyle(hoverPct)}
          >
            <span className="text-faint">{hoverLabelFor(activeIdx, maxLen, xLabels)}</span>
            {series.map((s) => {
              if (activeIdx >= s.points.length) return null;
              return (
                <span key={s.label} className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="size-1.5 rounded-full" style={{ background: s.color }} />
                  <span className="text-muted">{s.label}</span>
                  <span className="font-medium text-fg">
                    {fmt(clampNonNegative(s.points[activeIdx]))}
                  </span>
                </span>
              );
            })}
          </div>
        )}
        {/* Y-scale: max sits on the top gridline (padY px), mid on the middle one
            (exactly 50% since padY + 0.5·(H − 2·padY) = H/2). */}
        {hasData && (
          <>
            <span
              className="pointer-events-none absolute left-1 -translate-y-full font-mono text-[0.714rem] leading-none text-faint"
              style={{ top: padY }}
            >
              {fmt(scaleMax)}
            </span>
            <span className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 font-mono text-[0.714rem] leading-none text-faint">
              {fmt(scaleMax / 2)}
            </span>
          </>
        )}
      </div>
      {xLabels && (
        <div className="mt-1 flex justify-between px-1 font-mono text-[0.714rem] text-faint">
          {(() => {
            const seen = new Map<string, number>();
            return xLabels.map((l) => {
              const count = (seen.get(l) ?? 0) + 1;
              seen.set(l, count);
              return <span key={`${l}#${count}`}>{l}</span>;
            });
          })()}
        </div>
      )}
      <p id={descId} className="sr-only">
        {hasData ? `latest ${fmt(latest)}, max ${fmt(dataMax)}` : 'no data yet'}
      </p>
    </div>
  );
}, areAreaChartPropsEqual);
