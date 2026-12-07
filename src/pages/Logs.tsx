import { useCallback, useMemo, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { EmptyState, OfflineBanner } from '@/components/ui/feedback';
import { SegmentedControl, Select } from '@/components/ui/form';
import { IconLogs, IconSearch } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatNumber, formatRelativeTime } from '@/lib/format';
import { MAX_EVENTS, useActivityStream } from '@/lib/useActivityStream';
import { usePolledData } from '@/lib/usePolledData';
import { discoverAllQueues } from './Jobs';

const ALL = '__all__';
const STATUS = ['all', 'waiting', 'active', 'completed', 'failed'] as const;
type StatusFilter = (typeof STATUS)[number];
const PAGE = 10;

export async function discoverAllLogQueues(signal?: AbortSignal) {
  const result = await discoverAllQueues(signal);
  if (
    !Number.isFinite(result.timestamp) ||
    result.queues.some(
      (entry) =>
        !Number.isSafeInteger(entry.waiting) ||
        entry.waiting < 0 ||
        !Number.isSafeInteger(entry.delayed) ||
        entry.delayed < 0 ||
        !Number.isSafeInteger(entry.active) ||
        entry.active < 0 ||
        !Number.isSafeInteger(entry.dlq) ||
        entry.dlq < 0 ||
        typeof entry.paused !== 'boolean'
    )
  ) {
    throw new Error('Queue discovery returned malformed queue summaries');
  }
  return result;
}

export function Logs() {
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const filterKey = `${status}\u0000${search}`;
  const [view, setView] = useState({ conn: connKey, queue: ALL, page: 0, filterKey });

  const sameConn = view.conn === connKey;
  const queue = sameConn ? view.queue : ALL;
  const page = sameConn && view.filterKey === filterKey ? view.page : 0;

  const setQueue = useCallback(
    (nextQueue: string) => setView({ conn: connKey, queue: nextQueue, page: 0, filterKey }),
    [connKey, filterKey]
  );
  const setPage = useCallback(
    (nextPage: number) =>
      setView((prev) => ({
        conn: connKey,
        queue: prev.conn === connKey ? prev.queue : ALL,
        page: nextPage,
        filterKey,
      })),
    [connKey, filterKey]
  );

  const {
    data: qs,
    error: discoveryError,
    refetch: refetchQueues,
  } = usePolledData((signal) => discoverAllLogQueues(signal), [], { intervalMs: 30000 });
  const {
    events,
    counters,
    throughput,
    connected,
    error: streamError,
  } = useActivityStream(queue === ALL ? undefined : queue);

  const queueOptions = useMemo(() => {
    const list = qs?.queues ?? [];
    const missing = queue !== ALL && !list.some((q) => q.name === queue);
    return (
      <>
        <option value={ALL}>All Queues</option>
        {missing && <option value={queue}>{queue}</option>}
        {list.map((q) => (
          <option key={q.name} value={q.name}>
            {q.name}
          </option>
        ))}
      </>
    );
  }, [qs, queue]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return events.filter((e) => {
      if (status !== 'all' && e.status !== status) return false;
      if (!term) return true;
      return (
        (e.event ?? '').toLowerCase().includes(term) ||
        (e.jobId ?? '').toLowerCase().includes(term) ||
        (e.name ?? '').toLowerCase().includes(term) ||
        (e.queue ?? '').toLowerCase().includes(term)
      );
    });
  }, [events, status, search]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE));
  const safePage = Math.min(page, pageCount - 1);

  return (
    <div>
      <PageHeader
        title="Activity Logs"
        description="Real-time job activity across all queues."
        live={connected}
      />
      {discoveryError && (
        <OfflineBanner
          onRetry={refetchQueues}
          message={`Could not discover queues — ${discoveryError.message}. The current stream can still be used.`}
        />
      )}
      {streamError && (
        <OfflineBanner message={`Event stream unavailable — ${streamError.message}. Retrying…`} />
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total Events" value={formatNumber(counters.total)} compact />
        <StatCard label="Completed" value={formatNumber(counters.completed)} tone="green" compact />
        <StatCard
          label="Failed"
          value={formatNumber(counters.failed)}
          tone={counters.failed ? 'red' : 'default'}
          compact
        />
        <StatCard label="Waiting" value={formatNumber(counters.waiting)} tone="amber" compact />
        <StatCard label="Active" value={formatNumber(counters.active)} tone="blue" compact />
        <StatCard label="Throughput" value={`${throughput.toFixed(1)}/s`} tone="accent" compact />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-48">
          <Select
            value={queue}
            aria-label="Filter by queue"
            name="classic-activity-queue-filter"
            autoComplete="off"
            onChange={(e) => setQueue(e.target.value)}
          >
            {queueOptions}
          </Select>
        </div>
        <SegmentedControl options={STATUS} value={status} onChange={setStatus} />
        <div className="relative ml-auto min-w-56 flex-1 md:max-w-xs">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            aria-label="Search by event, queue, or job ID"
            name="classic-activity-search"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by event, queue, or job ID…"
            className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
        </div>
      </div>
      <p className="-mt-2 mb-4 text-xs text-faint">
        Search and filters cover the last {MAX_EVENTS} streamed events held in this browser.
      </p>

      {rows.length === 0 ? (
        <EmptyState
          icon={<IconLogs />}
          title={
            streamError
              ? 'Event stream unavailable'
              : events.length > 0
                ? 'No events match the current filters'
                : connected
                  ? 'Waiting for activity…'
                  : 'Connecting to the event stream…'
          }
          hint={
            streamError
              ? `${streamError.message}. The dashboard is retrying automatically.`
              : events.length > 0
                ? 'Clear or adjust the status filter or search term to view buffered events.'
                : 'Job events stream in here live as they happen on the server.'
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[0.786rem] uppercase tracking-wider text-faint">
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Event</th>
                <th className="px-5 py-3 font-medium">Queue</th>
                <th className="px-5 py-3 text-right font-medium">Timestamp</th>
                <th className="px-5 py-3 text-right font-medium">ID</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(safePage * PAGE, safePage * PAGE + PAGE).map((e) => (
                <tr
                  key={e.seq}
                  className="border-b border-line last:border-0 hover:bg-surface-2/40"
                >
                  <td className="px-5 py-3">
                    <StatusBadge status={e.status} />
                  </td>
                  <td className="px-5 py-3 text-fg">{e.event || 'job event'}</td>
                  <td className="px-5 py-3">
                    <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-xs text-muted">
                      {e.queue || '—'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right text-faint">
                    {formatRelativeTime(e.timestamp)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs text-faint">
                    {e.jobId || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        page={safePage}
        pageSize={PAGE}
        total={rows.length}
        onPageChange={setPage}
        label="events"
      />
    </div>
  );
}
