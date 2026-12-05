import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { cn } from '@/lib/cn';
import { formatBytes, formatDuration, formatNumber, formatUptime } from '@/lib/format';
import type { AggregateFleetMetrics, ClusterNodeRow, FleetGcSummary } from './fleetCluster';

function formatRate(n: number): string {
  if (!Number.isFinite(n)) return '0/s';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k/s`;
  if (n >= 10 || Number.isInteger(n)) return `${Math.round(n)}/s`;
  return `${n.toFixed(1)}/s`;
}

function statusStyle(status: ClusterNodeRow['status']): { label: string; className: string } {
  switch (status) {
    case 'online':
      return { label: 'ONLINE', className: 'text-success' };
    case 'draining':
      return { label: 'DRAINING', className: 'text-warning' };
    case 'stale':
      return { label: 'STALE', className: 'text-warning' };
    case 'degraded':
      return { label: 'DEGRADED', className: 'text-danger' };
    case 'offline':
      return { label: 'OFFLINE', className: 'text-danger' };
  }
}

export function FleetClusterPanel({
  metrics,
  rows,
  gcBusy,
  gcResult,
  canGc,
  onGcAll,
}: {
  metrics: AggregateFleetMetrics;
  rows: readonly ClusterNodeRow[];
  gcBusy: boolean;
  gcResult: FleetGcSummary | null;
  canGc: boolean;
  onGcAll: () => void;
}) {
  const hasTelemetry =
    metrics.totalPushPerSec !== null ||
    metrics.totalRssMb !== null ||
    rows.some((row) => row.source === 'peer' || row.namespace !== null);
  if (!hasTelemetry) return null;

  const hasPeers = rows.some((row) => row.source === 'peer');

  return (
    <div className="mb-6 space-y-4">
      <section
        aria-label="Aggregate fleet telemetry"
        className="overflow-hidden rounded-xl border border-line bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/60 px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold uppercase tracking-wider text-accent">
              Cluster Telemetry
            </span>
            {metrics.namespaces.length > 0 && (
              <span className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[0.714rem] text-cyan">
                ns:{metrics.namespaces.join(', ')}
              </span>
            )}
            {metrics.drainingBrokers > 0 && (
              <span className="rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 font-mono text-[0.714rem] font-bold uppercase text-warning">
                {metrics.drainingBrokers} draining
              </span>
            )}
            {metrics.staleBrokers > 0 && (
              <span className="rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 font-mono text-[0.714rem] font-bold uppercase text-warning">
                {metrics.staleBrokers} stale
              </span>
            )}
          </div>
          <Button size="sm" disabled={gcBusy || !canGc} onClick={onGcAll}>
            {gcBusy ? 'Compacting…' : 'Compact all (GC)'}
          </Button>
        </div>

        <div className="grid grid-cols-2 divide-y divide-line md:grid-cols-4 md:divide-x md:divide-y-0">
          <MetricCell
            label="Active Brokers"
            value={`${metrics.onlineBrokers}/${metrics.totalBrokers}`}
            tone={
              metrics.staleBrokers > 0 || metrics.drainingBrokers > 0
                ? 'text-warning'
                : metrics.onlineBrokers === metrics.totalBrokers
                  ? 'text-success'
                  : 'text-danger'
            }
            sub={hasPeers ? 'direct + PG peers' : 'direct profiles'}
          />
          <MetricCell
            label="Fleet Throughput"
            value={
              metrics.totalPushPerSec === null ? '—' : `▲ ${formatRate(metrics.totalPushPerSec)}`
            }
            tone="text-cyan"
            sub={
              metrics.totalCompletePerSec !== null || metrics.totalFailPerSec !== null
                ? `✓ ${formatRate(metrics.totalCompletePerSec ?? 0)} · × ${formatRate(metrics.totalFailPerSec ?? 0)}`
                : 'deduped by brokerId'
            }
          />
          <MetricCell
            label="Worst Latency"
            value={metrics.worstP99Ms === null ? '—' : `p99 ${metrics.worstP99Ms.toFixed(1)}ms`}
            tone={
              metrics.worstP99Ms !== null && metrics.worstP99Ms > 100
                ? 'text-warning'
                : 'text-accent'
            }
            sub={
              metrics.worstP95Ms === null ? 'no samples' : `p95 ${metrics.worstP95Ms.toFixed(1)}ms`
            }
          />
          <MetricCell
            label="Aggregate RSS"
            value={
              metrics.totalRssMb === null ? '—' : formatBytes(metrics.totalRssMb * 1024 * 1024)
            }
            tone="text-fg"
            sub="across distinct online pods"
          />
        </div>

        {gcResult && (
          <div
            role="status"
            className={cn(
              'border-t border-line px-3.5 py-2 font-mono text-xs',
              gcResult.failed.length > 0 ? 'text-warning' : 'text-success'
            )}
          >
            GC completed on {gcResult.succeeded} broker{gcResult.succeeded === 1 ? '' : 's'}
            {gcResult.failed.length > 0
              ? ` · ${gcResult.failed.length} failed (${gcResult.failed.map((f) => `${f.name}: ${f.error}`).join('; ')})`
              : '.'}
          </div>
        )}
      </section>

      {rows.length > 0 && (
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/40 px-4 py-2.5">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-fg">
              Active-Active HA Brokers
            </h2>
            <span className="font-mono text-[0.786rem] text-faint">
              /dashboard cluster sessions (bunqueue_brokers)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-2/50 text-[0.714rem] uppercase tracking-wider text-faint">
                  <th className="px-3.5 py-2">Broker</th>
                  <th className="px-3 py-2">Source</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Leases</th>
                  <th className="px-3 py-2 text-right">Workers</th>
                  <th className="px-3 py-2 text-right">Push/s</th>
                  <th className="px-3 py-2 text-right">p99</th>
                  <th className="px-3 py-2 text-right">RSS</th>
                  <th className="px-3 py-2 text-right">Uptime</th>
                  <th className="px-3.5 py-2 text-right">Heartbeat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => {
                  const st = statusStyle(row.status);
                  return (
                    <tr key={row.key} className="hover:bg-surface-2/40">
                      <td className="px-3.5 py-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-fg">{row.brokerId}</span>
                          {row.label !== row.brokerId && (
                            <span className="text-[0.786rem] text-faint">({row.label})</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            'rounded border px-1.5 py-0.5 text-[0.714rem] font-semibold uppercase',
                            row.source === 'direct'
                              ? 'border-line-cyan bg-surface-active text-cyan'
                              : 'border-line bg-surface-2 text-muted'
                          )}
                        >
                          {row.source === 'direct' ? 'DIRECT' : 'PEER'}
                        </span>
                      </td>
                      <td className={cn('px-3 py-2 font-bold', st.className)}>{st.label}</td>
                      <td
                        className={cn(
                          'px-3 py-2 text-right tnum',
                          row.activeLeases === null ? 'text-faint/60' : 'text-fg'
                        )}
                      >
                        {row.activeLeases === null ? '—' : formatNumber(row.activeLeases)}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 text-right tnum',
                          row.workers === null ? 'text-faint/60' : 'text-fg'
                        )}
                      >
                        {row.workers === null ? '—' : formatNumber(row.workers)}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 text-right tnum',
                          row.pushPerSec === null ? 'text-faint/60' : 'text-cyan'
                        )}
                      >
                        {row.pushPerSec === null ? '—' : formatRate(row.pushPerSec)}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 text-right tnum',
                          row.p99Ms === null ? 'text-faint/60' : 'text-accent'
                        )}
                      >
                        {row.p99Ms === null ? '—' : `${row.p99Ms.toFixed(1)}ms`}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 text-right tnum',
                          row.rssMb === null ? 'text-faint/60' : 'text-muted'
                        )}
                      >
                        {row.rssMb === null ? '—' : formatBytes(row.rssMb * 1024 * 1024)}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 text-right tnum',
                          row.uptimeMs === null ? 'text-faint/60' : 'text-muted'
                        )}
                      >
                        {row.uptimeMs === null ? '—' : formatUptime(row.uptimeMs / 1000)}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 text-right tnum',
                          row.heartbeatAgeMs === null ? 'text-faint/60' : 'text-muted'
                        )}
                      >
                        {row.heartbeatAgeMs === null ? '—' : formatDuration(row.heartbeatAgeMs)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function MetricCell({
  label,
  value,
  tone,
  sub,
}: {
  label: string;
  value: string;
  tone: string;
  sub: string;
}) {
  return (
    <div className="px-3.5 py-3">
      <div className="text-[0.714rem] uppercase tracking-wider text-faint">{label}</div>
      <div className={cn('mt-1 font-mono text-base font-bold tnum', tone)}>{value}</div>
      <div className="mt-0.5 font-mono text-[0.786rem] text-faint">{sub}</div>
    </div>
  );
}
