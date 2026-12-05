import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { formatBytes } from '@/lib/format';
import type { FleetNodeSnapshot } from './fleetClient';

function formatRate(n: number): string {
  if (!Number.isFinite(n)) return '0/s';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k/s`;
  return n >= 10 || Number.isInteger(n) ? `${Math.round(n)}/s` : `${n.toFixed(1)}/s`;
}

function Dot({ ok, reachable }: { ok: boolean; reachable: boolean }) {
  const color = !reachable ? 'bg-danger' : ok ? 'bg-success' : 'bg-warning';
  return <span className={`inline-block size-2 rounded-full ${color}`} />;
}

export function FleetNodeCard({
  snapshot,
  active,
  busy,
  actionError,
  onActivate,
  onAction,
}: {
  snapshot: FleetNodeSnapshot;
  active: boolean;
  busy?: string;
  actionError?: string;
  onActivate: () => void;
  onAction: (action: 'start' | 'stop' | 'restart') => void;
}) {
  const { target, server, agent, telemetry } = snapshot;
  const status = agent.status;
  const external = status?.managementMode === 'external';
  const running = external ? status?.reachable === true : status?.status === 'running';
  const transitioning =
    busy !== undefined || status?.status === 'starting' || status?.status === 'stopping';
  const storage =
    status?.storageMode === 'postgres'
      ? `PostgreSQL · ${status.postgresNamespace ?? 'default'}`
      : telemetry?.cluster
        ? `PostgreSQL · ${telemetry.cluster.namespace}`
        : (status?.storageMode ?? 'unknown');
  const serverLabel = !server.reachable
    ? `offline · ${server.error ?? 'unreachable'}`
    : telemetry?.draining
      ? `draining (HTTP 503)${server.version ? ` · v${server.version}` : ''}`
      : `${server.healthy ? 'healthy' : 'degraded'}${server.version ? ` · v${server.version}` : ''}`;

  return (
    <Card className={active ? 'border-line-cyan bg-surface-active/35' : undefined}>
      <CardHeader
        title={target.name}
        action={
          active ? (
            <span className="rounded border border-line-cyan bg-surface-active px-2 py-0.5 font-mono text-[0.714rem] font-semibold uppercase tracking-wider text-cyan">
              active
            </span>
          ) : (
            <Button size="sm" onClick={onActivate}>
              Use node
            </Button>
          )
        }
      />
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 font-mono text-xs">
        <dt className="text-faint">Server</dt>
        <dd className="flex min-w-0 items-center gap-2 text-muted">
          <Dot ok={server.healthy && !telemetry?.draining} reachable={server.reachable} />
          <span className="truncate" title={target.baseUrl}>
            {serverLabel}
          </span>
        </dd>
        <dt className="text-faint">Agent</dt>
        <dd className="flex min-w-0 items-center gap-2 text-muted">
          <Dot ok={agent.healthy} reachable={agent.reachable} />
          <span className="truncate" title={target.agentBaseUrl}>
            {agent.reachable
              ? `${status?.status ?? 'connected'}${external ? ' · external' : ''}`
              : `offline · ${agent.error ?? 'unreachable'}`}
          </span>
        </dd>
        <dt className="text-faint">Storage</dt>
        <dd className="truncate font-mono text-muted" title={status?.postgresTarget}>
          {storage}
        </dd>
        {(status?.storageMode === 'postgres' || telemetry?.cluster) && (
          <>
            <dt className="text-faint">Cluster</dt>
            <dd className="truncate font-mono text-muted">
              {status?.postgresTarget ??
                (telemetry?.cluster
                  ? `${telemetry.cluster.brokerId} (${telemetry.cluster.nodes.length} pods)`
                  : 'configured PostgreSQL')}
            </dd>
          </>
        )}
        {telemetry && (telemetry.pushPerSec !== null || telemetry.rssMb !== null) && (
          <>
            <dt className="text-faint">Telemetry</dt>
            <dd className="truncate font-mono text-muted tnum">
              {telemetry.pushPerSec !== null ? `▲ ${formatRate(telemetry.pushPerSec)}` : '—'}
              {telemetry.p99Ms !== null ? ` · p99 ${telemetry.p99Ms.toFixed(1)}ms` : ''}
              {telemetry.rssMb !== null ? ` · ${formatBytes(telemetry.rssMb * 1024 * 1024)}` : ''}
            </dd>
          </>
        )}
      </dl>
      {actionError && (
        <p role="status" className="mt-3 text-xs text-danger">
          {actionError}
        </p>
      )}
      {!external && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          <Button
            size="sm"
            variant="success"
            disabled={!agent.reachable || running || transitioning}
            onClick={() => onAction('start')}
          >
            Start
          </Button>
          <Button
            size="sm"
            variant="warning"
            disabled={!agent.reachable || !running || transitioning}
            onClick={() => onAction('stop')}
          >
            Stop
          </Button>
          <Button
            size="sm"
            disabled={!agent.reachable || transitioning}
            onClick={() => onAction('restart')}
          >
            {busy === 'restart' ? 'Restarting…' : 'Restart'}
          </Button>
        </div>
      )}
    </Card>
  );
}
