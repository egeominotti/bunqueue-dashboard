import { useCallback, useMemo, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { Select } from '@/components/ui/form';
import { IconDlq } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { StatCard } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import { FLOW_BULK_RETRY_UNAVAILABLE, FLOW_DELETION_UNAVAILABLE } from '@/lib/flowMutationSafety';
import { formatNumber, formatRelativeTime } from '@/lib/format';
import type { DlqEntry } from '@/lib/types';
import { usePolledData } from '@/lib/usePolledData';
import { parseClassicDlqPage } from './classicPayloads';
import { discoverAllQueues, jobDataName } from './Jobs';

const PAGE_SIZE = 25;

function validQueueCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// Classic pages share the same bounded, strict pagination walk as Jobs. DLQ
// additionally consumes the summary counters, so validate every merged row
// before publishing anything to the selector.
export async function discoverAllDlqQueues(signal?: AbortSignal) {
  const result = await discoverAllQueues(signal);
  if (
    !Number.isFinite(result.timestamp) ||
    result.queues.some(
      (entry) =>
        !validQueueCount(entry.waiting) ||
        !validQueueCount(entry.delayed) ||
        !validQueueCount(entry.active) ||
        !validQueueCount(entry.dlq) ||
        typeof entry.paused !== 'boolean'
    )
  ) {
    throw new Error('Queue discovery returned malformed queue summaries');
  }
  return result;
}

export function Dlq() {
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const [selection, setSelection] = useState({ conn: connKey, queue: '', page: 0 });

  const {
    data: qs,
    error: discoveryError,
    loading: discoveryLoading,
    refetch: refetchQueues,
  } = usePolledData((signal) => discoverAllDlqQueues(signal), [], { intervalMs: 30000 });

  const sameConn = selection.conn === connKey;
  const chosenQueue = sameConn ? selection.queue : '';
  const defaultQueue = qs?.queues?.length
    ? (qs.queues.find((q) => q.dlq > 0) ?? qs.queues[0]).name
    : '';
  const queue = chosenQueue || defaultQueue;
  const page = sameConn ? selection.page : 0;

  const setPage = useCallback(
    (nextPage: number) =>
      setSelection((prev) => ({
        conn: connKey,
        queue: prev.conn === connKey ? prev.queue : queue,
        page: nextPage,
      })),
    [connKey, queue]
  );

  const queueOptions = useMemo(() => {
    const list = qs?.queues ?? [];
    const missing = Boolean(queue) && !list.some((q) => q.name === queue);
    return (
      <>
        {missing && <option value={queue}>{queue}</option>}
        {list.map((q) => (
          <option key={q.name} value={q.name}>
            {q.name} {q.dlq ? `(${q.dlq})` : ''}
          </option>
        ))}
      </>
    );
  }, [qs, queue]);

  const fetcher = useCallback(
    async (signal: AbortSignal) => {
      if (!queue) return { entries: [] as DlqEntry[], total: 0 };
      return parseClassicDlqPage(await api.dlq(queue, PAGE_SIZE, page * PAGE_SIZE, signal));
    },
    [queue, page]
  );
  const { data, error, loading, refetch } = usePolledData(fetcher, [queue, page]);

  const entries = data?.entries ?? [];

  return (
    <div>
      {error && data && (
        <OfflineBanner
          message="DLQ refresh failed — showing the last successful page."
          onRetry={refetch}
        />
      )}
      {discoveryError && (
        <OfflineBanner
          onRetry={refetchQueues}
          message={`Could not discover queues — ${discoveryError.message}. Retry before selecting a queue.`}
        />
      )}
      <PageHeader
        title="Dead Letter Queue"
        description="Jobs that exhausted their retries."
        live={!!queue && !!data && !error && !discoveryError}
        actions={
          <>
            <Button size="sm" disabled title={FLOW_BULK_RETRY_UNAVAILABLE}>
              Retry all
            </Button>
            <Button variant="danger" size="sm" disabled title={FLOW_DELETION_UNAVAILABLE}>
              Purge
            </Button>
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="w-56">
          <Select
            value={queue}
            aria-label="Queue"
            name="classic-dlq-queue"
            autoComplete="off"
            onChange={(e) => setSelection({ conn: connKey, queue: e.target.value, page: 0 })}
          >
            {queueOptions}
          </Select>
        </div>
        <div className="w-40">
          <StatCard
            label="DLQ Entries"
            value={queue && data ? formatNumber(data.total) : '—'}
            tone={queue && data?.total ? 'red' : 'default'}
            compact
          />
        </div>
      </div>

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
          title={qs?.queues.length === 0 ? 'No queues available' : 'Select a queue'}
          hint="A queue must be selected before its dead letter entries can be inspected."
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<IconDlq />}
          title="Dead letter queue is empty"
          hint="Jobs land here after exhausting their retry attempts."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[0.786rem] uppercase tracking-wider text-faint">
                <th className="px-5 py-3 font-medium">Job ID</th>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Reason</th>
                <th className="px-5 py-3 text-right font-medium">Attempts</th>
                <th className="px-5 py-3 text-right font-medium">Failed</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e, i) => (
                <tr
                  key={e.job.id || i}
                  className="border-b border-line last:border-0 align-top hover:bg-surface-2/40"
                >
                  <td className="px-5 py-3 font-mono text-xs text-muted">{e.job.id}</td>
                  <td className="px-5 py-3 text-fg">
                    {e.job.name ?? jobDataName(e.job.data) ?? 'default'}
                  </td>
                  <td className="max-w-md px-5 py-3 text-xs text-red-400/90">
                    {String(e.reason || e.error || '—')}
                  </td>
                  <td className="px-5 py-3 text-right tnum text-muted">
                    {e.attempts?.length ?? e.job.attempts ?? '—'}
                  </td>
                  <td className="px-5 py-3 text-right text-faint">
                    {formatRelativeTime(e.attempts?.at(-1)?.failedAt ?? e.enteredAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && (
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
