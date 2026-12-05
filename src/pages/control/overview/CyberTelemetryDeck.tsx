import { memo } from 'react';
import { Link } from 'react-router';
import { DotMatrixSparkline } from '@/components/ui/DotMatrixSparkline';
import { SegmentedBar } from '@/components/ui/SegmentedBar';
import { cn } from '@/lib/cn';
import { formatNumber, formatPercent } from '@/lib/format';
import { type LatencyBand, type OverviewSnapshot, WAITING_AMBER_THRESHOLD } from './model';

function fmtLatency(v: number | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return v < 10 ? v.toFixed(1) : Math.round(v).toString();
}

function fmtRate(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return v >= 1000 ? `${(v / 1000).toFixed(1)}k/s` : `${v.toFixed(1)}/s`;
}

function LatencyRow({ label, band }: { label: string; band: LatencyBand | null }) {
  return (
    <div className="grid min-h-[25px] grid-cols-[3rem_1fr_1fr_1fr] items-center gap-2 text-xs leading-5 tnum">
      <span className="text-muted">{label}</span>
      <span>
        <span className="text-faint">p50 </span>
        <span className="font-semibold text-cyan">{fmtLatency(band?.p50)}</span>
      </span>
      <span>
        <span className="text-faint">p95 </span>
        <span className="font-semibold text-warning">{fmtLatency(band?.p95)}</span>
      </span>
      <span className="text-right">
        <span className="text-faint">p99 </span>
        <span className="font-semibold text-accent">{fmtLatency(band?.p99)}</span>
      </span>
    </div>
  );
}

function TotalRow({
  label,
  value,
  tone,
  to,
  badge,
}: {
  label: string;
  value: string;
  tone: string;
  to?: string;
  badge?: string;
}) {
  const inner = (
    <div className="flex min-h-[25px] items-center justify-between gap-2 rounded-sm px-1 text-xs leading-5 transition-colors group-hover:bg-surface-active">
      <span className="text-muted group-hover:text-fg">{label}</span>
      <span className={cn('font-semibold tnum', tone)}>
        {value}
        {badge ? <span className="ml-1 font-bold text-danger">{badge}</span> : null}
      </span>
    </div>
  );
  if (!to) return inner;
  return (
    <Link
      to={to}
      className="group block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {inner}
    </Link>
  );
}

/**
 * Compact 4-row, 3-column framed telemetry strip mirroring `bunqueue top`:
 * THROUGHPUT (fixed-pixel dot-matrix) │ LATENCY (ms) + Heap │ TOTALS.
 */
export const CyberTelemetryDeck = memo(function CyberTelemetryDeck({
  snapshot,
  rate,
  sparkPoints,
  embedded = false,
}: {
  snapshot: OverviewSnapshot;
  rate: number | null;
  sparkPoints: readonly number[];
  embedded?: boolean;
}) {
  const { overview, readyTotal } = snapshot;
  const { stats, throughput, memory, crons, workers, percentiles } = overview;
  const peak = sparkPoints.reduce(
    (max, val) => (val > max ? val : max),
    throughput.pushPerSec + throughput.pullPerSec
  );
  const okRate = rate == null ? null : Math.max(0, 1 - rate);
  const heapUsed = memory.heapUsed;
  const heapTotal = memory.heapTotal;
  const heapRatio =
    heapUsed != null && heapTotal != null && heapTotal > 0 ? heapUsed / heapTotal : null;

  const grid = (
    <div className="grid grid-cols-1 divide-y divide-line lg:grid-cols-[1.35fr_1.15fr_0.75fr] lg:divide-x lg:divide-y-0">
      {/* Column 1: THROUGHPUT */}
      <div className="flex flex-col justify-start gap-2 px-3.5 py-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <div className="flex items-baseline gap-2">
            <span className="font-bold uppercase tracking-wider text-cyan">THROUGHPUT</span>
            <span className="text-[0.786rem] text-faint tnum">peak {fmtRate(peak)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[0.786rem] tnum">
            <span className="text-cyan" title="Push rate">
              ▲{fmtRate(throughput.pushPerSec)}
            </span>
            <span className="text-success" title="Complete rate">
              ✓{fmtRate(throughput.completePerSec ?? throughput.pullPerSec)}
            </span>
            <span
              className={(throughput.failPerSec ?? 0) > 0 ? 'font-bold text-danger' : 'text-faint'}
              title="Fail rate"
            >
              ✗{fmtRate(throughput.failPerSec ?? 0)}
            </span>
          </div>
        </div>

        <DotMatrixSparkline
          points={sparkPoints}
          columns={70}
          rows={11}
          height={66}
          ariaLabel="Throughput dot-matrix sparkline"
        />
      </div>

      {/* Column 2: LATENCY (ms) + Heap — 4 aligned rows matching Col 3 */}
      <div className="flex flex-col justify-start gap-1.5 px-3.5 py-2.5">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-bold tracking-wider text-accent">
            LATENCY <span className="normal-case">(ms)</span>
          </span>
          <span
            className={cn(
              'font-bold tnum',
              rate == null ? 'text-faint' : rate > 0.05 ? 'text-danger' : 'text-success'
            )}
          >
            {okRate == null ? '—' : `${formatPercent(okRate)} OK`}
          </span>
        </div>

        <div className="space-y-0.5">
          <LatencyRow label="Push" band={percentiles.push} />
          <LatencyRow label="Pull" band={percentiles.pull} />
          <LatencyRow label="Ack" band={percentiles.ack} />
          <div className="grid min-h-[25px] grid-cols-[3rem_1fr_auto] items-center gap-2 pt-0.5 text-xs leading-5">
            <span className="text-muted">Heap</span>
            <SegmentedBar
              size="sm"
              widthClass="w-28 sm:w-32"
              ariaLabel={
                heapUsed != null && heapTotal != null
                  ? `Heap usage ${Math.round(heapUsed)} of ${Math.round(heapTotal)} MB`
                  : `RSS memory ${Math.round(memory.rss)} MB`
              }
              total={heapTotal != null && heapTotal > 0 ? heapTotal : Math.max(1, memory.rss * 1.5)}
              segments={[
                {
                  key: 'heap-base',
                  value:
                    heapUsed != null
                      ? Math.min(heapUsed, (heapTotal ?? heapUsed) * 0.7)
                      : memory.rss,
                  colorClass: 'bg-success',
                  label: 'Heap',
                },
                {
                  key: 'heap-high',
                  value:
                    heapUsed != null && heapTotal != null && heapUsed > heapTotal * 0.7
                      ? heapUsed - heapTotal * 0.7
                      : 0,
                  colorClass: heapRatio != null && heapRatio > 0.85 ? 'bg-danger' : 'bg-amber-400',
                  label: 'Pressure',
                },
              ]}
            />
            <span className="text-right text-[0.786rem] text-faint tnum">
              {heapUsed != null && heapTotal != null
                ? `${Math.round(heapUsed)}/${Math.round(heapTotal)}M`
                : `${Math.round(memory.rss)}M`}
            </span>
          </div>
        </div>
      </div>

      {/* Column 3: TOTALS — 4 tight rows matching Col 2 */}
      <div className="flex flex-col justify-start gap-1.5 px-3.5 py-2.5">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-bold uppercase tracking-wider text-warning">TOTALS</span>
          <span className="text-[0.786rem] text-faint tnum">
            {workers.active != null && workers.total != null
              ? `W:${workers.active}/${workers.total}`
              : `${crons.total} cron`}
          </span>
        </div>

        <div className="space-y-0.5">
          <TotalRow
            label="Wait"
            value={formatNumber(readyTotal)}
            tone={readyTotal > WAITING_AMBER_THRESHOLD ? 'text-warning' : 'text-cyan'}
            to="/jobs?status=waiting"
          />
          <TotalRow
            label="Active"
            value={formatNumber(stats.active)}
            tone={stats.active > 0 ? 'text-success' : 'text-faint'}
            to="/jobs?status=active"
          />
          <TotalRow
            label="Delay"
            value={formatNumber(stats.delayed)}
            tone={stats.delayed > 0 ? 'text-warning' : 'text-faint'}
          />
          <TotalRow
            label="DLQ"
            value={formatNumber(stats.dlq)}
            tone={stats.dlq > 0 ? 'text-danger' : 'text-faint'}
            badge={stats.dlq > 0 ? '!' : undefined}
            to="/dlq"
          />
        </div>
      </div>
    </div>
  );

  if (embedded) return grid;
  return (
    <section
      aria-label="Live telemetry"
      className="mb-4 overflow-hidden rounded-xl border border-line bg-surface"
    >
      {grid}
    </section>
  );
});
