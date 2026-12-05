import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { OfflineBanner } from '@/components/ui/feedback';
import { SegmentedControl, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { bq } from '@/lib/bq';
import { useControlConnectionEpoch } from '@/lib/controlConnectionEpoch';
import { formatNumber, formatRelativeTime } from '@/lib/format';
import type { ActivityEvent } from '@/lib/types';
import { useActivityStream } from '@/lib/useActivityStream';
import { usePageShortcuts } from '@/lib/usePageShortcuts';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';

const ALL = '__all__';
const EMPTY_NAMES: string[] = [];
const STATUS = ['all', 'waiting', 'active', 'completed', 'failed'] as const;
type StatusFilter = (typeof STATUS)[number];
const PAGE = 10;
// Mirrors MAX_EVENTS in useActivityStream — the ring buffer search/filters run over.
const BUFFER_SIZE = 250;

export function LogsPro() {
  const connectionEpoch = useControlConnectionEpoch();
  // Scope queue selection and paused snapshots to the monotonic connection epoch
  // so A -> B -> A connection or queue switches cannot resurrect stale state.
  const [queue, setQueue] = useScopedState(connectionEpoch, ALL);
  const streamTarget = `${connectionEpoch}\u0000${queue}`;
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  usePageShortcuts({ searchRef });
  const filterKey = `${streamTarget}\u0000${status}\u0000${search}`;
  const [page, setPage] = useScopedState(filterKey, 0);
  // Follow/pause: non-null holds the snapshot of `events` taken when the user
  // paused — resets synchronously whenever queue or connection changes.
  const [frozen, setFrozen] = useScopedState<ActivityEvent[] | null>(streamTarget, null);
  const paused = frozen !== null;

  // Dropdown options only — single summary request, slow-polled off the SSE cadence.
  const {
    data: discoveredQueues,
    error: discoveryError,
    refetch: refetchQueues,
  } = usePolledData(
    async (signal) => (await bq.queuesSummary(signal)).map((item) => item.name),
    [],
    { intervalMs: 30000 }
  );
  const queueNames = discoveredQueues ?? EMPTY_NAMES;
  const {
    events,
    counters,
    throughput,
    connected,
    error: streamError,
  } = useActivityStream(queue === ALL ? undefined : queue);

  const source = frozen ?? events;
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return source.filter((e) => {
      if (status !== 'all' && e.status !== status) return false;
      if (!term) return true;
      return (
        (e.jobId ?? '').toLowerCase().includes(term) || (e.queue ?? '').toLowerCase().includes(term)
      );
    });
  }, [source, status, search]);

  const queueOptions = useMemo(() => {
    const missing = queue !== ALL && !queueNames.includes(queue);
    return (
      <>
        <option value={ALL}>All Queues</option>
        {missing && <option value={queue}>{queue}</option>}
        {queueNames.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </>
    );
  }, [queue, queueNames]);

  // Events that arrived since pause. seq is monotonic per stream, so the head
  // delta survives the ring buffer dropping old entries; clamped because a
  // reconnect resets seq to 0.
  const newSincePause = paused ? Math.max(0, (events[0]?.seq ?? 0) - (frozen[0]?.seq ?? 0)) : 0;

  const safePage = Math.min(page, Math.max(0, Math.ceil(filtered.length / PAGE) - 1));
  const start = safePage * PAGE;
  const rows = filtered.slice(start, start + PAGE);

  return (
    <div>
      <PageHeader
        title="Activity Logs"
        description="Real-time job activity across all queues."
        live={connected && !paused}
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
            aria-label="Filter by queue"
            name="activity-queue-filter"
            autoComplete="off"
            value={queue}
            onChange={(e) => {
              setFrozen(null);
              setQueue(e.target.value);
            }}
          >
            {queueOptions}
          </Select>
        </div>
        <SegmentedControl options={STATUS} value={status} onChange={setStatus} />
        <Button
          size="sm"
          variant={paused ? 'warning' : 'default'}
          onClick={() => setFrozen(paused ? null : events)}
          title={
            paused
              ? 'Resume applying live events to the list'
              : 'Freeze the visible list while the stream keeps buffering'
          }
        >
          {paused
            ? `Resume${newSincePause ? ` — ${formatNumber(newSincePause)} new` : ''}`
            : 'Following · Pause'}
        </Button>
        <SearchInput
          inputRef={searchRef}
          aria-label="Search by job ID or queue"
          clearLabel="Clear activity search"
          name="activity-search"
          autoComplete="off"
          value={search}
          onChange={setSearch}
          placeholder="Search by job ID or queue…"
          wrapperClassName="ml-auto min-w-56 flex-1 md:max-w-xs"
        />
      </div>
      <p className="-mt-2 mb-4 text-xs text-faint">
        Search and filters cover the last {BUFFER_SIZE} streamed events held in this browser.
      </p>

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full font-mono text-xs">
            <thead>
              <tr className="border-b border-line bg-bg/50 text-left text-[0.714rem] uppercase tracking-wider text-faint">
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Event</th>
                <th className="px-4 py-2.5 font-medium">Queue</th>
                <th className="px-4 py-2.5 text-right font-medium">Timestamp</th>
                <th className="px-4 py-2.5 text-right font-medium">ID</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-xs text-faint">
                    {streamError
                      ? `Event stream unavailable — ${streamError.message}. Retrying…`
                      : !connected
                        ? 'Connecting to the event stream…'
                        : source.length > 0
                          ? 'No events match the current filters.'
                          : paused
                            ? 'Stream paused with no events.'
                            : 'Waiting for activity…'}
                  </td>
                </tr>
              ) : (
                rows.map((e) => (
                  <tr
                    key={e.seq}
                    className="border-b border-line/70 last:border-0 transition-colors hover:bg-surface-active/55"
                  >
                    <td className="px-4 py-2.5">
                      <StatusBadge status={e.status} />
                    </td>
                    <td className="px-4 py-2.5 text-fg">
                      {e.event}
                      {e.status === 'failed' && e.error && (
                        <div
                          className="mt-0.5 max-w-64 truncate text-[0.786rem] text-danger"
                          title={e.error}
                        >
                          {e.error}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {e.queue ? (
                        <Link
                          to={`/queues/${encodeURIComponent(e.queue)}`}
                          className="rounded border border-line bg-surface-2 px-2 py-0.5 text-cyan transition-colors hover:border-line-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan"
                        >
                          {e.queue}
                        </Link>
                      ) : (
                        <span className="rounded bg-surface-2 px-2 py-0.5 text-muted">—</span>
                      )}
                    </td>
                    <td
                      className="px-4 py-2.5 text-right text-faint tnum"
                      title={new Date(e.timestamp).toISOString()}
                    >
                      {formatRelativeTime(e.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-faint">
                      {e.jobId ? (
                        <span className="inline-flex items-center gap-1">
                          <Link
                            to={`/job?id=${encodeURIComponent(e.jobId)}`}
                            className="text-cyan hover:underline"
                          >
                            {e.jobId}
                          </Link>
                          <CopyButton value={e.jobId} />
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Pagination
        page={safePage}
        pageSize={PAGE}
        total={filtered.length}
        onPageChange={setPage}
        label="events"
      />
    </div>
  );
}
