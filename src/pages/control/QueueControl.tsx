import { useCallback, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { StatusDot } from '@/components/ui/StatusBadge';
import { QueueOperationsPanel } from '@/features/queue-operations/ui/QueueOperationsPanel';
import { bq } from '@/lib/bq';
import { formatNumber } from '@/lib/format';
import { confirmAction } from '@/lib/governance';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { useServerActionGuard } from '@/lib/useServerActionGuard';
import { ConfigLoadError, DlqConfigForm, StallForm } from './queue/ConfigForms';
import { LifecycleCard, LimitsCards } from './queue/QueueActions';
import {
  actionResultCount,
  assertQueueDetail,
  COUNT_KEYS,
  fetchQueueConfigs,
  loadAllQueuePages,
  resolveQueueSelection,
  stripVolatileQueueDetail,
} from './queue/queueDiscovery';

export {
  actionResultCount,
  loadAllQueuePages,
  resolveQueueSelection,
} from './queue/queueDiscovery';

export function QueueControl() {
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const [selection, setSelection] = useState<{ connKey: string; queue: string }>({
    connKey,
    queue: '',
  });
  const [operationsRevision, setOperationsRevision] = useState(0);
  const selectedQueue = selection.connKey === connKey ? selection.queue : '';
  const setSelectedQueue = (next: string) => setSelection({ connKey, queue: next });

  const {
    data: qs,
    error: discoveryError,
    loading: discoveryLoading,
    refetch: refetchQueues,
  } = usePolledData(
    async (signal) => {
      const result = await loadAllQueuePages(signal);
      return { queues: result.queues.map((entry) => ({ name: entry.name })) };
    },
    [],
    { intervalMs: 30_000 }
  );
  const activeQueue = qs ? resolveQueueSelection(selectedQueue, qs.queues) : '';
  const actionGuard = useServerActionGuard(`queue-control:${activeQueue}`);
  const [scopeEpoch, setScopeEpoch] = useState(() => ({ key: actionGuard.scopeKey, id: 0 }));
  if (scopeEpoch.key !== actionGuard.scopeKey) {
    setScopeEpoch({ key: actionGuard.scopeKey, id: scopeEpoch.id + 1 });
  }
  const stateScope = scopeEpoch.key === actionGuard.scopeKey ? scopeEpoch.id : scopeEpoch.id + 1;
  const [busy, setBusy] = useScopedState(stateScope, false);
  const [msg, setMsg] = useScopedState<{ queue: string; ok: boolean; text: string } | null>(
    stateScope,
    null
  );

  const fetcher = useCallback(
    async (signal: AbortSignal) => {
      if (!activeQueue) return null;
      const detail = await bq.queueDetail(activeQueue, false, signal);
      assertQueueDetail(detail, activeQueue);
      return { queue: activeQueue, detail: stripVolatileQueueDetail(detail) };
    },
    [activeQueue]
  );
  const { data: raw, error, loading, refetch } = usePolledData(fetcher, [activeQueue]);
  const data = raw?.queue === activeQueue && Boolean(activeQueue) ? raw : null;

  const configFetcher = useCallback(
    (signal: AbortSignal) =>
      activeQueue ? fetchQueueConfigs(activeQueue, signal) : Promise.resolve(null),
    [activeQueue]
  );
  const {
    data: rawConfig,
    loading: configLoading,
    refetch: refetchConfig,
  } = usePolledData(configFetcher, [activeQueue], { intervalMs: 30_000 });
  const configData = rawConfig?.queue === activeQueue && Boolean(activeQueue) ? rawConfig : null;

  const run = (
    label: string,
    fn: () => Promise<unknown>,
    confirmMsg?: string,
    onSuccess?: () => void
  ) => {
    const targetQueue = activeQueue;
    if (!targetQueue) return;
    if (confirmMsg && !confirmAction(confirmMsg)) return;
    const lease = actionGuard.begin('queue-write');
    if (!lease) return;
    setBusy(true);
    setMsg(null);
    void (async () => {
      try {
        const summary = await bq.queuesSummary();
        if (!lease.isCurrent()) return;
        if (!summary.some((candidate) => candidate.name === targetQueue)) {
          throw new Error(`Queue "${targetQueue}" no longer exists`);
        }
        const count = actionResultCount(await fn());
        if (!lease.isCurrent()) return;
        setMsg({
          queue: targetQueue,
          ok: true,
          text: `${label}${count != null ? `: ${count}` : ' ✓'}`,
        });
        onSuccess?.();
        setOperationsRevision((revision) => revision + 1);
        await refetch();
      } catch (e) {
        if (lease.isCurrent()) {
          setMsg({ queue: targetQueue, ok: false, text: (e as Error).message });
        }
      } finally {
        if (lease.finish()) setBusy(false);
      }
    })();
  };

  return (
    <div>
      <PageHeader
        title="Queue Control"
        description="Full per-queue operations and configuration."
        live={
          !!activeQueue &&
          !!data?.detail &&
          !!configData?.stall &&
          !!configData?.dlq &&
          !error &&
          !discoveryError
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="w-56">
          <Select
            value={activeQueue}
            aria-label="Queue"
            name="queue-control-queue"
            autoComplete="off"
            onChange={(e) => setSelectedQueue(e.target.value)}
          >
            {(qs?.queues ?? []).map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
          </Select>
        </div>
        {data?.detail && (
          <StatusDot
            label={data.detail.paused ? 'Paused' : 'Active'}
            tone={data.detail.paused ? 'amber' : 'green'}
          />
        )}
        {msg?.queue === activeQueue && (
          <span role="status" className={msg.ok ? 'text-xs text-success' : 'text-xs text-danger'}>
            {msg.text}
          </span>
        )}
      </div>

      {discoveryError && (
        <OfflineBanner
          onRetry={refetchQueues}
          message={`Could not discover queues — ${discoveryError.message}. Retry to choose a queue.`}
        />
      )}

      {error && data && (
        <OfflineBanner
          message="Queue refresh failed — showing the last successful configuration."
          onRetry={refetch}
        />
      )}

      {error && !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : discoveryLoading && !qs && !activeQueue && !discoveryError ? (
        <LoadingState label="Discovering queues…" />
      ) : loading && !data ? (
        <LoadingState />
      ) : discoveryError && !activeQueue ? (
        <p role="alert" className="text-sm text-warning">
          Queue discovery failed. Retry the request above before choosing a queue.
        </p>
      ) : !data?.detail ? (
        !error && (
          <p className="text-sm text-faint">
            {qs?.queues.length === 0 ? 'No queues are available.' : 'Select a queue.'}
          </p>
        )
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            {COUNT_KEYS.map((k) => (
              <StatCard key={k} label={k} value={formatNumber(data.detail.counts[k])} compact />
            ))}
          </div>

          <LifecycleCard
            key={`${activeQueue}:lifecycle`}
            queue={activeQueue}
            paused={data.detail.paused}
            busy={busy}
            run={run}
          />
          <LimitsCards
            key={`${activeQueue}:limits`}
            queue={activeQueue}
            busy={busy}
            run={run}
            context="queue-control"
          />
          <QueueOperationsPanel
            key={`${actionGuard.scopeKey}:${activeQueue}:sdk-operations`}
            queue={activeQueue}
            refreshKey={operationsRevision}
            onApplied={() => setOperationsRevision((revision) => revision + 1)}
          />

          {configData || !configLoading ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {configData?.stall ? (
                <StallForm
                  key={`${activeQueue}:stall`}
                  queue={activeQueue}
                  config={configData.stall}
                  onSaved={async () => {
                    setMsg({ queue: activeQueue, ok: true, text: 'Stall config saved ✓' });
                    await refetchConfig();
                  }}
                />
              ) : (
                <ConfigLoadError title="Stall detection" onRetry={refetchConfig} />
              )}
              {configData?.dlq ? (
                <DlqConfigForm
                  key={`${activeQueue}:dlq`}
                  queue={activeQueue}
                  config={configData.dlq}
                  onSaved={async () => {
                    setMsg({ queue: activeQueue, ok: true, text: 'DLQ config saved ✓' });
                    await refetchConfig();
                  }}
                />
              ) : (
                <ConfigLoadError title="DLQ policy" onRetry={refetchConfig} />
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
