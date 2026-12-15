import { useEffect, useMemo, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { LoadingState } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { SafeLink } from '@/components/ui/SafeLink';
import {
  type FleetNodeSnapshot,
  postgresTopologyKey,
  runFleetGc,
  runFleetLifecycle,
} from '@/features/fleet/fleetClient';
import {
  buildClusterInventory,
  computeAggregateFleetMetrics,
  type FleetGcSummary,
} from '@/features/fleet/fleetCluster';
import { FleetClusterPanel } from '@/features/fleet/FleetClusterPanel';
import { FleetNodeCard } from '@/features/fleet/FleetNodeCard';
import { useFleetSnapshots } from '@/features/fleet/useFleetSnapshots';
import { cn } from '@/lib/cn';
import { confirmAction } from '@/lib/governance';
import { useScopedState } from '@/lib/useScopedState';

const EMPTY_BUSY: Record<string, string> = {};
const EMPTY_ERRORS: Record<string, string> = {};

function topologyGroups(nodes: readonly FleetNodeSnapshot[]) {
  const groups = new Map<string, FleetNodeSnapshot[]>();
  for (const node of nodes) {
    const key = postgresTopologyKey(node);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), node]);
  }
  return [...groups.entries()].map(([key, members]) => {
    const status = members[0]?.agent.status;
    const cluster = members[0]?.telemetry?.cluster;
    return {
      key,
      target: status?.postgresTarget ?? 'PostgreSQL Active-Active Cluster',
      namespace: status?.postgresNamespace ?? cluster?.namespace ?? 'default',
      members,
    };
  });
}

export function Fleet() {
  const profiles = useConnectionStore((state) => state.profiles);
  const activeProfileId = useConnectionStore((state) => state.activeProfileId);
  const activateProfile = useConnectionStore((state) => state.activateProfile);
  const profilesKey = useMemo(() => JSON.stringify(profiles), [profiles]);
  const { data, error, loading, refetch } = useFleetSnapshots(profilesKey);
  const [busy, setBusy] = useScopedState<Record<string, string>>(profilesKey, EMPTY_BUSY);
  const [actionErrors, setActionErrors] = useScopedState<Record<string, string>>(
    profilesKey,
    EMPTY_ERRORS
  );
  const [gcBusy, setGcBusy] = useState(false);
  const [gcResult, setGcResult] = useScopedState<FleetGcSummary | null>(profilesKey, null);
  const busyRef = useRef<Set<string>>(new Set());
  const actionControllers = useRef<Map<string, AbortController>>(new Map());
  const mounted = useRef(true);
  const actionGeneration = useRef(0);
  const topology = useMemo(() => topologyGroups(data ?? []), [data]);
  const clusterRows = useMemo(() => buildClusterInventory(data ?? []), [data]);
  const fleetMetrics = useMemo(
    () => computeAggregateFleetMetrics(data ?? [], clusterRows),
    [clusterRows, data]
  );
  const onlineProfileIds = useMemo(
    () => (data ?? []).filter((node) => node.server.reachable).map((node) => node.target.id),
    [data]
  );

  useEffect(() => {
    mounted.current = true;
    const busyIds = busyRef.current;
    const controllers = actionControllers.current;
    return () => {
      mounted.current = false;
      actionGeneration.current += 1;
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
      busyIds.clear();
    };
  }, []);

  useEffect(() => {
    actionGeneration.current += 1;
    for (const controller of actionControllers.current.values()) controller.abort();
    actionControllers.current.clear();
    busyRef.current.clear();
  }, [profilesKey]);

  const compactAll = async () => {
    if (gcBusy || onlineProfileIds.length === 0) return;
    if (
      !confirmAction(
        `Run memory compaction (POST /gc) on ${onlineProfileIds.length} reachable broker${onlineProfileIds.length === 1 ? '' : 's'}?`
      )
    ) {
      return;
    }
    const generation = actionGeneration.current;
    setGcBusy(true);
    setGcResult(null);
    try {
      const summary = await runFleetGc(onlineProfileIds);
      if (mounted.current && generation === actionGeneration.current) {
        setGcResult(summary);
        void refetch();
      }
    } finally {
      if (mounted.current && generation === actionGeneration.current) setGcBusy(false);
    }
  };

  const act = async (snapshot: FleetNodeSnapshot, action: 'start' | 'stop' | 'restart') => {
    const id = snapshot.target.id;
    if (busyRef.current.has(id)) return;
    if (
      action !== 'start' &&
      !confirmAction(
        `${action === 'stop' ? 'Stop' : 'Restart'} ${snapshot.target.name}? In-flight jobs on this broker may be interrupted.`
      )
    ) {
      return;
    }
    const generation = actionGeneration.current;
    const controller = new AbortController();
    busyRef.current.add(id);
    actionControllers.current.set(id, controller);
    setBusy((current) => ({ ...current, [id]: action }));
    setActionErrors((current) => ({ ...current, [id]: '' }));
    try {
      await runFleetLifecycle(id, action, controller.signal, snapshot.target.agentBaseUrl);
      if (mounted.current && generation === actionGeneration.current) await refetch();
    } catch (failure) {
      if (
        mounted.current &&
        generation === actionGeneration.current &&
        !controller.signal.aborted
      ) {
        setActionErrors((current) => ({ ...current, [id]: (failure as Error).message }));
      }
    } finally {
      if (actionControllers.current.get(id) === controller) {
        actionControllers.current.delete(id);
      }
      if (generation === actionGeneration.current) {
        busyRef.current.delete(id);
        if (mounted.current) {
          setBusy((current) => {
            const next = { ...current };
            delete next[id];
            return next;
          });
        }
      }
    }
  };

  return (
    <div>
      <PageHeader
        title="Fleet"
        description="Operate every Bunqueue broker and verify shared PostgreSQL topology."
        actions={
          <>
            <SafeLink
              to="/settings"
              className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Manage nodes
            </SafeLink>
            <Button onClick={() => void refetch()}>Refresh all</Button>
          </>
        }
      />

      <dl className="mb-4 grid grid-cols-1 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface font-mono sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="flex items-baseline justify-between gap-2 px-3.5 py-2.5">
          <dt className="text-[0.786rem] uppercase tracking-wider text-faint">Configured nodes</dt>
          <dd className="text-base font-bold tnum text-fg">{profiles.length}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-2 px-3.5 py-2.5">
          <dt className="text-[0.786rem] uppercase tracking-wider text-faint">Healthy APIs</dt>
          <dd
            className={cn(
              'text-base font-bold tnum',
              !data
                ? 'text-muted'
                : data.every((node) => node.server.healthy)
                  ? 'text-success'
                  : 'text-warning'
            )}
          >
            {!data
              ? `—/${profiles.length}`
              : `${data.filter((node) => node.server.healthy).length}/${profiles.length}`}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-2 px-3.5 py-2.5">
          <dt className="text-[0.786rem] uppercase tracking-wider text-faint">
            PostgreSQL clusters
          </dt>
          <dd className="text-base font-bold tnum text-cyan">{topology.length}</dd>
        </div>
      </dl>

      {error && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-2 text-sm text-danger"
        >
          Fleet refresh failed: {error.message}
        </div>
      )}

      <FleetClusterPanel
        metrics={fleetMetrics}
        rows={clusterRows}
        gcBusy={gcBusy}
        gcResult={gcResult}
        canGc={onlineProfileIds.length > 0}
        onGcAll={() => void compactAll()}
      />

      {topology.length > 0 && (
        <Card className="mb-6">
          <CardHeader title="Shared PostgreSQL topology" />
          <div className="flex flex-col gap-3">
            {topology.map((group) => (
              <div
                key={group.key}
                className="rounded-lg border border-line bg-surface-2/40 px-4 py-3"
              >
                <div className="font-mono text-sm text-fg">{group.target}</div>
                <div className="mt-1 text-xs text-muted">
                  namespace <span className="font-mono text-fg">{group.namespace}</span> ·{' '}
                  {group.members.length} broker{group.members.length === 1 ? '' : 's'}:{' '}
                  {group.members.map((node) => node.target.name).join(', ')}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {loading && !data ? (
        <LoadingState label="Checking every Bunqueue node…" />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {(data ?? []).map((snapshot) => (
            <FleetNodeCard
              key={snapshot.target.id}
              snapshot={snapshot}
              active={snapshot.target.id === activeProfileId}
              busy={busy[snapshot.target.id]}
              actionError={actionErrors[snapshot.target.id]}
              onActivate={() => activateProfile(snapshot.target.id)}
              onAction={(action) => void act(snapshot, action)}
            />
          ))}
        </div>
      )}

      <p className="mt-5 text-xs leading-relaxed text-faint">
        Active-Active PostgreSQL brokers share queues, jobs, flows, crons, workers, broker sessions
        (bunqueue_brokers), and events across every pod in the same namespace. Connecting a single
        Kubernetes Service VIP automatically discovers every peer pod via /dashboard. Lifecycle,
        process logs/configuration, and in-memory webhooks remain node-local.
      </p>
    </div>
  );
}
