import { useEffect, useMemo, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { LoadingState } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { SafeLink } from '@/components/ui/SafeLink';
import { StatCard } from '@/components/ui/StatCard';
import {
  type FleetNodeSnapshot,
  postgresTopologyKey,
  runFleetLifecycle,
} from '@/features/fleet/fleetClient';
import { FleetNodeCard } from '@/features/fleet/FleetNodeCard';
import { useFleetSnapshots } from '@/features/fleet/useFleetSnapshots';

function topologyGroups(nodes: readonly FleetNodeSnapshot[]) {
  const groups = new Map<string, FleetNodeSnapshot[]>();
  for (const node of nodes) {
    const key = postgresTopologyKey(node);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), node]);
  }
  return [...groups.entries()].map(([key, members]) => {
    const status = members[0]?.agent.status;
    return {
      key,
      target: status?.postgresTarget ?? 'configured PostgreSQL',
      namespace: status?.postgresNamespace ?? 'default',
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
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const busyRef = useRef<Set<string>>(new Set());
  const actionControllers = useRef<Map<string, AbortController>>(new Map());
  const mounted = useRef(true);
  const actionGeneration = useRef(0);
  const topology = useMemo(() => topologyGroups(data ?? []), [data]);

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
    setBusy({});
    setActionErrors({});
  }, [profilesKey]);

  const act = async (snapshot: FleetNodeSnapshot, action: 'start' | 'stop' | 'restart') => {
    const id = snapshot.target.id;
    if (busyRef.current.has(id)) return;
    if (
      action !== 'start' &&
      !window.confirm(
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

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard label="Configured nodes" value={profiles.length} compact />
        <StatCard
          label="Healthy APIs"
          value={
            !data
              ? `—/${profiles.length}`
              : `${data.filter((node) => node.server.healthy).length}/${profiles.length}`
          }
          tone={!data ? 'default' : data.every((node) => node.server.healthy) ? 'green' : 'amber'}
          compact
        />
        <StatCard label="PostgreSQL clusters" value={topology.length} compact />
      </div>

      {error && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-2 text-sm text-danger"
        >
          Fleet refresh failed: {error.message}
        </div>
      )}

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
        PostgreSQL-backed queues, jobs, flows, crons, workers, limits, durable metrics and events
        are visible through every healthy broker in the same target and namespace. Lifecycle,
        process logs/configuration and in-memory webhooks are node-local; Workflow Engine storage
        uses each profile&apos;s agent data path.
      </p>
    </div>
  );
}
