import { useRef } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { OfflineBanner } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { bq } from '@/lib/bq';
import { confirmAction } from '@/lib/governance';
import { useControlActionGuard } from '@/lib/useControlActionGuard';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { AgentInfoCard } from './server/AgentInfoCard';
import { ConfigCard } from './server/ConfigCard';
import { ProcessLogs } from './server/ProcessLogs';
import { StatusConsole } from './server/StatusConsole';
import { StoragePanel } from './server/StoragePanel';

/** Process vitals from GET /health (RAM in MB, live connection counts). */
interface HealthVitals {
  memory?: { rss?: number; heapUsed?: number; heapTotal?: number };
  connections?: { tcp?: number; ws?: number; sse?: number };
}

const statusRequestIds = new WeakMap<object, number>();

export function ServerControl() {
  const statusRequestSequence = useRef(0);
  const { data, error, refetch } = usePolledData(async (signal) => {
    const requestId = ++statusRequestSequence.current;
    const result = await bq.control.status(signal);
    statusRequestIds.set(result, requestId);
    return result;
  }, []);
  const actionGuard = useControlActionGuard('server-lifecycle');
  const [busy, setBusy] = useScopedState<string | null>(actionGuard.scopeKey, null);
  const [actionError, setActionError] = useScopedState<string | null>(actionGuard.scopeKey, null);
  const [actionNotice, setActionNotice] = useScopedState<string | null>(
    `${actionGuard.scopeKey}:notice`,
    null
  );

  // RAM + connections come from the server's own /health, not the agent —
  // only poll it while the process is running (it can't answer otherwise).
  const external = data?.managementMode === 'external';
  const serverUp = external ? data?.reachable === true : data?.status === 'running';
  const { data: health } = usePolledData(
    (signal) => (serverUp ? bq.health(signal) : Promise.resolve(null)),
    [serverUp]
  );
  const vitals = serverUp ? ((health ?? null) as HealthVitals | null) : null;

  // Spell out the blast radius in stop/restart confirms: live connection counts
  // when /health has them, so the operator knows what a kill actually severs.
  const blastRadius = vitals?.connections
    ? ` This drops ${vitals.connections.tcp ?? 0} TCP / ${vitals.connections.ws ?? 0} WS connections; in-flight jobs are interrupted.`
    : ' In-flight jobs are interrupted.';

  const run = async (
    label: string,
    fn: () => Promise<unknown>,
    confirmMsg?: string,
    successNotice?: string
  ) => {
    const lease = actionGuard.begin('lifecycle');
    if (!lease) return;
    if (confirmMsg && !confirmAction(confirmMsg)) {
      lease.finish();
      return;
    }
    if (!lease.isCurrent()) {
      lease.finish();
      return;
    }
    setBusy(label);
    setActionError(null);
    setActionNotice(null);
    try {
      await fn();
      if (!lease.isCurrent()) return;
      if (successNotice) setActionNotice(successNotice);
      await refetch();
    } catch (e) {
      if (!lease.isCurrent()) return;
      setActionError((e as Error).message);
    } finally {
      if (lease.finish()) setBusy(null);
    }
  };

  if (error && !data) {
    return (
      <div>
        <PageHeader title="Server" description="Start, stop and restart the bunqueue server." />
        <OfflineBanner
          message="Control agent unreachable — server lifecycle controls are unavailable."
          onRetry={refetch}
        />
        <Card>
          <CardHeader title="Control agent not running" />
          <p className="text-sm text-muted">
            The local control agent is unreachable at{' '}
            <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{bq.agentBase}</code>. It
            manages the bunqueue server process (start / stop / restart). Start it with:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs">
            bun start{'      '}# agent + dashboard together (recommended){'\n'}bun run agent
            {'   '}# agent only, if the dashboard is already running
          </pre>
          <p className="mt-3 text-xs text-faint">
            This page reconnects automatically once the agent is up — no reload needed.
          </p>
        </Card>
      </div>
    );
  }

  const status = data?.status ?? 'stopped';
  const running = status === 'running';
  const transitioning = status === 'starting' || status === 'stopping' || busy != null;
  // Agent was reachable once (data cached) but the poll now fails — without
  // this the console keeps asserting "Running / healthy" with a live-ticking
  // uptime for an agent (and possibly server) that is dead.
  const stale = error != null && data != null;

  return (
    <div>
      <PageHeader
        title="Server"
        description={
          external
            ? 'Observe the Bunqueue server managed by an external supervisor.'
            : 'Supervise the bunqueue server process — lifecycle, configuration, storage and logs.'
        }
      />

      {actionError && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-2 text-sm text-danger"
        >
          {actionError}
        </div>
      )}

      {actionNotice && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-2 text-sm text-success"
        >
          {actionNotice}
        </div>
      )}

      {stale && (
        <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-2 text-sm text-warning">
          Control agent unreachable — showing last known state. Lifecycle actions are disabled until
          it responds again.
        </div>
      )}

      <StatusConsole
        status={data}
        agentBase={bq.agentBase}
        stale={stale}
        vitals={vitals}
        transitioning={transitioning}
        busy={busy}
        onStart={() => run('starting', () => bq.control.start())}
        onStop={() =>
          run('stopping', () => bq.control.stop(), `Stop the bunqueue server?${blastRadius}`)
        }
        onRestart={() =>
          run(
            'restarting',
            () => bq.control.restart(),
            `Restart the bunqueue server?${blastRadius}`
          )
        }
        onReloadTls={() =>
          run(
            'reloading TLS',
            () => bq.control.reloadTls(),
            undefined,
            'TLS certificates reloaded via SIGHUP.'
          )
        }
      />

      {external ? (
        <Card>
          <CardHeader title="Managed externally" />
          <p className="text-sm text-muted">
            This dashboard is attached to{' '}
            <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">
              {data?.externalUrl ?? 'BUNQUEUE_URL'}
            </code>
            . Start, stop, restart and launch configuration are intentionally unavailable while{' '}
            <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">BUNQUEUE_MANAGED=0</code>.
            Use systemd, Docker, Kubernetes or the broker's external supervisor instead.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ConfigCard
            status={data}
            onSaved={refetch}
            running={running}
            statusRequestId={data ? statusRequestIds.get(data) : undefined}
            getStatusRequestSequence={() => statusRequestSequence.current}
            transitioning={transitioning}
            stale={stale}
          />
          <div className="flex flex-col gap-6">
            {data?.db && <StoragePanel db={data.db} />}
            <ProcessLogs />
          </div>
        </div>
      )}

      <div className="mt-6">
        <AgentInfoCard agentBase={bq.agentBase} />
      </div>
    </div>
  );
}
