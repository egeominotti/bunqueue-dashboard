import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { toast } from '@/components/dashboard/stores/toastStore';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { IconDlq } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import type { DlqEntryFull } from '@/lib/bqTypes';
import { downloadCsv } from '@/lib/exportFile';
import { FLOW_BULK_RETRY_UNAVAILABLE } from '@/lib/flowMutationSafety';
import type { QueueSummary } from '@/lib/types';
import { usePageSearchParams } from '@/lib/usePageSearchParams';
import { usePolledData } from '@/lib/usePolledData';
import { DlqFilters, DlqQueueGrid, DlqSummary } from './dlq/DlqProControls';
import { DlqProTable } from './dlq/DlqProTable';
import { fetchDlqPage, safeIso, useDlqSelection } from './dlq/dlqShared';
import { loadAllQueuePages } from './QueueControl';

const PAGE_SIZE = 25;
const EMPTY_QUEUES: QueueSummary[] = [];
const EMPTY_BY_REASON: Record<string, number> = {};
const EMPTY_ENTRIES: DlqEntryFull[] = [];

export function DlqPro() {
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const [params, setParams] = usePageSearchParams();
  const {
    queue,
    page,
    reason,
    search,
    expanded,
    resetQueue,
    setPage,
    setReason,
    setSearch,
    toggleExpanded,
  } = useDlqSelection(connKey);
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const autoPicked = useRef(false);
  const appliedUrlQueue = useRef<string | null>(null);
  const prevConnKey = useRef(connKey);

  const clearQueueParam = useCallback(() => {
    setParams(
      (prev) => {
        if (!prev.has('queue')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('queue');
        return next;
      },
      { replace: true }
    );
  }, [setParams]);

  const {
    data: qs,
    error: discoveryError,
    loading: discoveryLoading,
    refetch: refetchQueues,
  } = usePolledData((signal) => loadAllQueuePages(signal), [], { intervalMs: 10000 });
  const queues = qs?.queues ?? EMPTY_QUEUES;
  const total = useMemo(() => (qs ? queues.reduce((a, q) => a + q.dlq, 0) : null), [qs, queues]);

  const fetcher = useCallback(
    (signal: AbortSignal) => fetchDlqPage(queue, page, PAGE_SIZE, signal),
    [queue, page]
  );
  const { data: raw, error, loading, refetch } = usePolledData(fetcher, [queue, page]);
  const data = raw?.queue === queue && raw.page === page ? raw : null;

  useEffect(() => {
    if (!data) return;
    const t = data.total ?? 0;
    if (page > 0 && page * PAGE_SIZE >= t) setPage(Math.max(0, Math.ceil(t / PAGE_SIZE) - 1));
  }, [data, page, setPage]);

  const selectQueue = (name: string) => {
    autoPicked.current = true;
    appliedUrlQueue.current = name || null;
    resetQueue(name);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (name) next.set('queue', name);
        else next.delete('queue');
        return next;
      },
      { replace: true }
    );
  };

  useEffect(() => {
    if (reason === 'all' || !data?.stats) return;
    if (!((data.stats.byReason?.[reason] ?? 0) > 0)) setReason('all');
  }, [data, reason, setReason]);

  const byReason = data?.stats?.byReason ?? EMPTY_BY_REASON;
  const reasons = useMemo(() => Object.keys(byReason).filter((r) => byReason[r] > 0), [byReason]);
  const topReason = useMemo(
    () => [...reasons].sort((a, b) => (byReason[b] ?? 0) - (byReason[a] ?? 0))[0],
    [reasons, byReason]
  );
  const dlqQueues = useMemo(
    () => queues.filter((q) => q.dlq > 0).sort((a, b) => b.dlq - a.dlq),
    [queues]
  );

  const urlQueue = params.get('queue');
  useEffect(() => {
    if (prevConnKey.current === connKey) return;
    prevConnKey.current = connKey;
    autoPicked.current = false;
    appliedUrlQueue.current = null;
    clearQueueParam();
  }, [clearQueueParam, connKey]);

  useEffect(() => {
    if (queue && qs && !qs.queues.some((q) => q.name === queue)) {
      appliedUrlQueue.current = null;
      resetQueue('');
      if (urlQueue === queue) clearQueueParam();
      return;
    }
    if (
      urlQueue &&
      urlQueue !== appliedUrlQueue.current &&
      queues.some((q) => q.name === urlQueue)
    ) {
      appliedUrlQueue.current = urlQueue;
      autoPicked.current = true;
      resetQueue(urlQueue);
      return;
    }
    if (autoPicked.current || queue) return;
    if (urlQueue && !qs) return;
    if (dlqQueues.length === 0) return;
    autoPicked.current = true;
    appliedUrlQueue.current = null;
    resetQueue(dlqQueues[0].name);
    if (urlQueue) clearQueueParam();
  }, [clearQueueParam, dlqQueues, qs, queue, queues, resetQueue, urlQueue]);

  const rawEntries = data?.entries ?? EMPTY_ENTRIES;
  const entries = useMemo(() => {
    let list = rawEntries;
    if (reason !== 'all') list = list.filter((e) => e.reason === reason);
    const term = search.trim().toLowerCase();
    if (term) list = list.filter((e) => e.job.id.toLowerCase().includes(term));
    return [...list].sort((a, b) =>
      sort === 'newest' ? b.enteredAt - a.enteredAt : a.enteredAt - b.enteredAt
    );
  }, [rawEntries, reason, search, sort]);

  const exportEntries = () => {
    const rows = entries.map((e) => ({
      jobId: e.job.id,
      reason: e.reason,
      error: e.error ?? '',
      enteredAt: safeIso(e.enteredAt),
      attempts: e.job.attempts ?? e.attempts?.length ?? 0,
    }));
    if (rows.length === 0) {
      toast.info('Nothing to export on this page');
      return;
    }
    downloadCsv(`dlq-${queue}-page-${page + 1}`, rows, [
      'jobId',
      'reason',
      'error',
      'enteredAt',
      'attempts',
    ]);
  };

  const healthy = total === 0 && !discoveryError;
  const filterActive = reason !== 'all' || search.trim() !== '';
  const pageScoped = (data?.total ?? 0) > PAGE_SIZE;

  return (
    <div>
      <PageHeader
        title="Dead Letter Queue"
        description="Jobs that failed after exhausting all retries. Inspect and export entries without mutating flow topology."
        live={!!queue && !!data && !data.statsError && !error && !discoveryError}
      />

      {error && data && (
        <OfflineBanner
          message="DLQ refresh failed — showing the last successful page."
          onRetry={refetch}
        />
      )}
      {discoveryError && (
        <OfflineBanner
          onRetry={refetchQueues}
          message={`Could not discover queue DLQ totals — ${discoveryError.message}. Health status is unavailable.`}
        />
      )}
      {data?.statsError && (
        <OfflineBanner
          message={`DLQ statistics are unavailable — ${data.statsError}. The entry list may still be current.`}
          onRetry={refetch}
        />
      )}

      <DlqSummary
        total={total}
        discoveryError={!!discoveryError}
        healthy={healthy}
        hasStats={Boolean(data?.stats)}
        statsUnavailable={Boolean(data?.statsError || (error && !data?.stats))}
        queue={queue}
        topReason={topReason}
        pendingRetry={data?.stats?.pendingRetry}
        reasonCount={data?.stats ? reasons.length : undefined}
      />
      <DlqQueueGrid queues={dlqQueues} queue={queue} onSelect={selectQueue} />
      <DlqFilters
        queue={queue}
        queues={queues}
        reason={reason}
        reasons={reasons}
        sort={sort}
        search={search}
        pageScoped={pageScoped}
        onQueue={selectQueue}
        onReason={setReason}
        onSort={setSort}
        onSearch={setSearch}
        onExport={exportEntries}
      />
      <p className="mb-4 text-xs text-warning">{FLOW_BULK_RETRY_UNAVAILABLE}</p>

      {error && !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : discoveryLoading && !qs && !queue && !discoveryError ? (
        <LoadingState label="Discovering queues…" />
      ) : loading && !data && !error ? (
        <LoadingState label="Loading DLQ…" />
      ) : discoveryError && !queue ? (
        <EmptyState
          icon={<IconDlq />}
          title="Could not discover queues"
          hint={`${discoveryError.message}. Retry the queue discovery request above.`}
        />
      ) : !queue ? (
        <EmptyState
          icon={<IconDlq />}
          title="Select a queue"
          hint="Choose a queue from the dropdown to view its dead letter queue entries."
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<IconDlq />}
          title={filterActive ? 'No matches on this page' : 'No dead letter entries'}
          hint={
            filterActive
              ? 'No entries on this page match your filter — the filter is page-scoped. Use the pager below to check other pages.'
              : 'This queue has no dead letter entries.'
          }
        />
      ) : (
        <DlqProTable entries={entries} expanded={expanded} onToggle={toggleExpanded} />
      )}

      {queue && data && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPageChange={setPage}
          label="entries"
        />
      )}
    </div>
  );
}
