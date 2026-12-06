import { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button } from '@/components/ui/Button';
import { EmptyState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { IconArrowRight, IconChevronLeft, IconPause, IconPlay } from '@/components/ui/icons';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge, StatusDot } from '@/components/ui/StatusBadge';
import { api } from '@/lib/api';
import { bq } from '@/lib/bq';
import { FLOW_DELETION_UNAVAILABLE } from '@/lib/flowMutationSafety';
import {
  errorRate,
  formatDuration,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  jobDuration,
} from '@/lib/format';
import { confirmAction } from '@/lib/governance';
import type { Job } from '@/lib/types';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { assertSuccessfulMutationResponse, useServerActionGuard } from '@/lib/useServerActionGuard';
import { jobDataName } from './jobs/classicJobsData';
import { QueueConfig } from './queue/QueueConfig';
import { EMPTY_QUEUE_DETAIL, loadClassicQueueDetail } from './queue/queueDetailData';

export function QueueDetail() {
  const { name = '' } = useParams();
  const actionGuard = useServerActionGuard(`classic-queue:${name}`);
  const [scopeEpoch, setScopeEpoch] = useState(() => ({ key: actionGuard.scopeKey, id: 0 }));
  if (scopeEpoch.key !== actionGuard.scopeKey) {
    setScopeEpoch({ key: actionGuard.scopeKey, id: scopeEpoch.id + 1 });
  }
  const stateScope = scopeEpoch.key === actionGuard.scopeKey ? scopeEpoch.id : scopeEpoch.id + 1;
  const [busy, setBusy] = useScopedState<string | null>(stateScope, null);
  const [actionError, setActionError] = useScopedState<string | null>(stateScope, null);

  const fetcher = useCallback(
    (signal: AbortSignal) => loadClassicQueueDetail(name, signal),
    [name]
  );
  const { data, error, loading, refetch } = usePolledData(fetcher, [name]);

  const d = data?.exists === true ? data : EMPTY_QUEUE_DETAIL;
  const recent = useMemo(
    () => [...d.jobs].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    [d.jobs]
  );

  const run = async (label: string, fn: () => Promise<unknown>, confirmMsg?: string) => {
    if (confirmMsg && !confirmAction(confirmMsg)) return;
    const lease = actionGuard.begin(label);
    if (!lease) return;
    setBusy(label);
    setActionError(null);
    try {
      const queues = await bq.queuesSummary();
      if (!lease.isCurrent()) return;
      if (!queues.some((queue) => queue.name === name)) {
        throw new Error(`Queue "${name}" no longer exists`);
      }
      const response = await fn();
      assertSuccessfulMutationResponse(response, label);
      if (!lease.isCurrent()) return;
      await refetch();
    } catch (e) {
      if (lease.isCurrent()) setActionError((e as Error).message);
    } finally {
      if (lease.finish()) setBusy(null);
    }
  };

  if (loading && !data && !error) return <LoadingState label={`Loading ${name}…`} />;
  if (error && !data) {
    return (
      <div>
        <h1 className="mb-4 font-mono text-2xl font-bold tracking-tight text-fg">{name}</h1>
        <OfflineBanner onRetry={refetch} />
      </div>
    );
  }

  if (data?.exists === false) {
    return (
      <div>
        {error && <OfflineBanner onRetry={refetch} />}
        <h1 className="mb-4 font-mono text-2xl font-bold tracking-tight text-fg">{name}</h1>
        <EmptyState
          title="Queue not found"
          hint={`No queue named "${name}" exists on the current Bunqueue server.`}
          action={
            <Link
              to="/queues-classic"
              className="rounded-lg border border-line px-3 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-fg"
            >
              Back to classic queues
            </Link>
          }
        />
      </div>
    );
  }

  const { detail } = d;
  const c = detail.counts;
  const rate = errorRate(c.completed ?? 0, c.failed ?? 0);
  const liveOk = !error && !d.recentJobsError;

  return (
    <div>
      {error && <OfflineBanner onRetry={refetch} />}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            to="/queues-classic"
            aria-label="Back to classic queues"
            className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <IconChevronLeft className="size-4" />
          </Link>
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-tight text-fg">{name}</h1>
            <div className="mt-1.5 flex items-center gap-3">
              <StatusDot
                label={detail.paused ? 'Paused' : 'Active'}
                tone={detail.paused ? 'amber' : 'green'}
              />
              <StatusDot label={liveOk ? 'Live' : 'Stale'} tone={liveOk ? 'green' : 'amber'} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {detail.paused ? (
            <Button
              variant="success"
              size="sm"
              disabled={busy != null}
              onClick={() => run('resume', () => api.resume(name))}
            >
              <IconPlay className="size-3.5" /> Resume
            </Button>
          ) : (
            <Button
              variant="warning"
              size="sm"
              disabled={busy != null}
              onClick={() => run('pause', () => api.pause(name))}
            >
              <IconPause className="size-3.5" /> Pause
            </Button>
          )}
          <Button size="sm" disabled title={FLOW_DELETION_UNAVAILABLE}>
            Drain
          </Button>
          <Button variant="danger" size="sm" disabled title={FLOW_DELETION_UNAVAILABLE}>
            Obliterate
          </Button>
        </div>
      </div>

      {actionError && (
        <div className="mb-4 rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-2 text-sm text-red-400">
          {actionError}
        </div>
      )}
      <p className="mb-4 text-xs text-warning">{FLOW_DELETION_UNAVAILABLE}</p>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-7">
        <StatCard label="Waiting" value={formatNumber(c.waiting)} tone="amber" />
        <StatCard
          label="Paused"
          value={formatNumber(c.paused)}
          tone={c.paused ? 'amber' : 'default'}
        />
        <StatCard label="Active" value={formatNumber(c.active)} tone="blue" />
        <StatCard label="Completed" value={formatNumber(c.completed)} tone="green" />
        <StatCard
          label="Failed"
          value={formatNumber(c.failed)}
          tone={c.failed ? 'red' : 'default'}
        />
        <StatCard label="Delayed" value={formatNumber(c.delayed)} tone="default" />
        <StatCard
          label="Error Rate"
          value={rate == null ? '—' : formatPercent(rate)}
          tone={rate == null ? 'default' : rate > 0.05 ? 'red' : 'green'}
        />
        {c.prioritized > 0 && (
          <StatCard label="Prioritized" value={formatNumber(c.prioritized)} tone="accent" />
        )}
        {c['waiting-children'] > 0 && (
          <StatCard
            label="Waiting Children"
            value={formatNumber(c['waiting-children'])}
            tone="default"
          />
        )}
      </div>

      <div className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-fg">Recent Jobs</h2>
          <Link
            to={`/jobs-classic?queue=${encodeURIComponent(name)}`}
            className="flex items-center gap-1 text-sm text-muted hover:text-fg"
          >
            View all jobs <IconArrowRight className="size-3.5" />
          </Link>
        </div>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[0.786rem] uppercase tracking-wider text-faint">
                <th className="px-5 py-3 font-medium">ID</th>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Duration</th>
                <th className="px-5 py-3 text-right font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {d.recentJobsError ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-danger">
                    <div className="flex flex-col items-center gap-2">
                      <span>Could not load recent jobs — {d.recentJobsError}.</span>
                      <Button size="sm" onClick={refetch}>
                        Retry
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : recent.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-faint">
                    No recent jobs.
                  </td>
                </tr>
              ) : (
                recent.map((j: Job) => (
                  <tr
                    key={j.id}
                    className="border-b border-line last:border-0 hover:bg-surface-2/40"
                  >
                    <td className="px-5 py-3 font-mono text-xs">
                      <Link
                        to={`/job?id=${encodeURIComponent(j.id)}`}
                        className="rounded text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                      >
                        {j.id}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-fg">
                      {j.name ?? jobDataName(j.data) ?? 'default'}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={String(j.state ?? j.status ?? 'waiting')} />
                    </td>
                    <td className="px-5 py-3 text-right tnum text-muted">
                      {formatDuration(jobDuration(j.startedAt as number, j.completedAt as number))}
                    </td>
                    <td className="px-5 py-3 text-right text-faint">
                      {formatRelativeTime(j.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <QueueConfig key={actionGuard.scopeKey} queue={name} />
    </div>
  );
}
