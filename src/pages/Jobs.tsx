import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { SegmentedControl, Select } from '@/components/ui/form';
import { IconSearch } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { StatCard } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import { errorRate, formatNumber, formatPercent } from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { parseClassicJobsOverview } from './classicPayloads';
import {
  ALL_QUEUES,
  CLASSIC_JOBS_PAGE_SIZE,
  discoverAllQueues,
  fetchClassicJobs,
  JOB_STATUS,
  JOBS_PER_QUEUE,
  jobDataName,
  resolveJobsEmptyMessage,
  type StatusFilter,
} from './jobs/classicJobsData';
import { ClassicJobsTable } from './jobs/ClassicJobsTable';

export { discoverAllQueues, jobDataName, MAX_ALL_QUEUE_JOB_FANOUT } from './jobs/classicJobsData';

export function Jobs() {
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const [params] = useSearchParams();
  const urlQueue = params.get('queue');
  const [queueState, setQueueState] = useState({
    conn: connKey,
    urlQueue,
    queue: urlQueue ?? ALL_QUEUES,
  });
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const queue =
    queueState.conn !== connKey
      ? ALL_QUEUES
      : queueState.urlQueue !== urlQueue
        ? (urlQueue ?? ALL_QUEUES)
        : queueState.queue;

  if (queueState.conn !== connKey || queueState.urlQueue !== urlQueue) {
    setQueueState({
      conn: connKey,
      urlQueue,
      queue: queueState.conn !== connKey ? ALL_QUEUES : (urlQueue ?? ALL_QUEUES),
    });
  }

  const setQueue = useCallback(
    (next: string) => setQueueState({ conn: connKey, urlQueue, queue: next }),
    [connKey, urlQueue]
  );

  const {
    data: qs,
    error: queuesError,
    refetch: refetchQueues,
  } = usePolledData((signal) => discoverAllQueues(signal), [], { intervalMs: 30000 });
  const {
    data: overview,
    error: overviewError,
    refetch: refetchOverview,
  } = usePolledData(async (signal) => parseClassicJobsOverview(await api.overview(signal)), []);

  const queueNames = useMemo(() => (qs?.queues ?? []).map((q) => q.name), [qs]);
  const queueNamesKey = useMemo(() => JSON.stringify(queueNames), [queueNames]);
  const discoveryPart = queue === ALL_QUEUES ? (qs ? queueNamesKey : 'pending') : 'single';
  const scopeKey = `${queue}\u0000${status}\u0000${discoveryPart}`;

  const queueOptions = useMemo(() => {
    const missing = queue !== ALL_QUEUES && !queueNames.includes(queue);
    return (
      <>
        <option value={ALL_QUEUES}>All Queues</option>
        {missing && <option value={queue}>{queue}</option>}
        {queueNames.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </>
    );
  }, [queue, queueNames]);

  const hasDiscovery = Boolean(qs);
  const fetcher = useCallback(
    (signal: AbortSignal) =>
      fetchClassicJobs({ queue, status, queueNames, hasDiscovery, scopeKey }, signal),
    [queue, status, queueNames, hasDiscovery, scopeKey]
  );

  const {
    data: loaded,
    error: jobsError,
    loading,
    refetch,
  } = usePolledData(fetcher, [scopeKey], { intervalMs: 15000 });
  const activeLoad = loaded?.scopeKey === scopeKey ? loaded : null;
  const jobs = activeLoad?.blockedReason ? null : (activeLoad?.jobs ?? null);

  // A new queue, status or search term starts again from the first page.
  const [page, setPage] = useScopedState(`${scopeKey}\u0000${search}`, 0);
  const { rows, matchingCount } = useMemo(() => {
    const list = jobs ?? [];
    const term = search.trim().toLowerCase();
    const filtered = term
      ? list.filter(
          (j) =>
            (typeof j.id === 'string' && j.id.toLowerCase().includes(term)) ||
            (typeof j.name === 'string' && j.name.toLowerCase().includes(term)) ||
            (jobDataName(j.data)?.toLowerCase().includes(term) ?? false)
        )
      : list;
    const start = page * CLASSIC_JOBS_PAGE_SIZE;
    return {
      rows: filtered.slice(start, start + CLASSIC_JOBS_PAGE_SIZE),
      matchingCount: filtered.length,
    };
  }, [jobs, search, page]);

  const stats = overview?.stats;
  const rate = stats ? errorRate(stats.totalCompleted, stats.totalFailed) : null;
  const statsValue = (value: number | undefined) => (stats ? formatNumber(value) : '—');
  const initialJobsLoading =
    (queue === ALL_QUEUES && !qs && !queuesError) || (loading && !activeLoad && !jobsError);
  const emptyMessage = resolveJobsEmptyMessage(
    activeLoad,
    queue,
    hasDiscovery,
    queuesError,
    jobsError,
    search
  );

  return (
    <div>
      <PageHeader
        title="Jobs Explorer"
        description="Browse, inspect, and manage individual jobs."
        live={
          !!activeLoad &&
          !queuesError &&
          !overviewError &&
          !jobsError &&
          !activeLoad.blockedReason &&
          activeLoad.failures.length === 0
        }
      />
      {queuesError && (
        <OfflineBanner
          message={`Queue discovery unavailable — ${queuesError.message}`}
          onRetry={refetchQueues}
        />
      )}
      {overviewError && (
        <OfflineBanner
          message={`Job totals unavailable — ${overviewError.message}`}
          onRetry={refetchOverview}
        />
      )}
      {jobsError && (
        <OfflineBanner message={`Could not load jobs — ${jobsError.message}`} onRetry={refetch} />
      )}
      {activeLoad?.blockedReason && <OfflineBanner message={activeLoad.blockedReason} />}
      {!!activeLoad?.failures.length && (
        <OfflineBanner
          message={`Could not load jobs from ${activeLoad.failures.length} of ${activeLoad.queueCount} queues: ${activeLoad.failures
            .slice(0, 3)
            .map((failure) => `${failure.queue} (${failure.message})`)
            .join(', ')}${activeLoad.failures.length > 3 ? ', …' : ''}`}
          onRetry={refetch}
        />
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Total"
          value={
            stats
              ? formatNumber(
                  stats.totalCompleted +
                    stats.totalFailed +
                    stats.waiting +
                    stats.active +
                    stats.delayed
                )
              : '—'
          }
          compact
        />
        <StatCard label="Waiting" value={statsValue(stats?.waiting)} tone="amber" compact />
        <StatCard label="Active" value={statsValue(stats?.active)} tone="blue" compact />
        <StatCard
          label="Completed"
          value={statsValue(stats?.totalCompleted)}
          hint="since restart"
          tone="green"
          compact
        />
        <StatCard
          label="Failed"
          value={statsValue(stats?.totalFailed)}
          hint="since restart"
          tone={stats?.totalFailed ? 'red' : 'default'}
          compact
        />
        <StatCard
          label="Error Rate"
          value={rate == null ? '—' : formatPercent(rate)}
          hint="since restart"
          tone={rate == null ? 'default' : rate > 0.05 ? 'red' : 'green'}
          compact
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-48">
          <Select
            value={queue}
            aria-label="Queue"
            name="jobs-queue"
            autoComplete="off"
            onChange={(e) => setQueue(e.target.value)}
          >
            {queueOptions}
          </Select>
        </div>
        <SegmentedControl options={JOB_STATUS} value={status} onChange={setStatus} />
        <div className="relative ml-auto min-w-56 flex-1 md:max-w-xs">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search jobs"
            name="jobs-search"
            autoComplete="off"
            placeholder="Search by ID or name…"
            className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
        </div>
      </div>

      {activeLoad && !activeLoad.blockedReason && (
        <p role="status" className="mb-3 text-xs text-faint">
          {queue === ALL_QUEUES
            ? `Queried all ${formatNumber(activeLoad.queueCount)} discovered queues`
            : `Queried ${queue}`}{' '}
          · up to {JOBS_PER_QUEUE} recent jobs per queue · {formatNumber(matchingCount)} loaded
        </p>
      )}

      {initialJobsLoading ? (
        <LoadingState label="Loading jobs…" />
      ) : (
        <>
          <ClassicJobsTable rows={rows} emptyMessage={emptyMessage} />
          <Pagination
            page={page}
            pageSize={CLASSIC_JOBS_PAGE_SIZE}
            total={matchingCount}
            onPageChange={setPage}
            label="jobs"
          />
        </>
      )}
    </div>
  );
}
