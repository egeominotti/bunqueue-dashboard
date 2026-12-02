import { useCallback, useMemo, useRef, useState } from 'react';
import { toast } from '@/components/dashboard/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { IconPause, IconPlay } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { StatCard } from '@/components/ui/StatCard';
import { bq } from '@/lib/bq';
import type { QueueSummaryFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { settledPool } from '@/lib/promisePool';
import { usePageShortcuts } from '@/lib/usePageShortcuts';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { assertSuccessfulMutationResponse, useServerActionGuard } from '@/lib/useServerActionGuard';
import { type QueueSortKey, QueuesTable } from './queues/QueuesTable';

const FANOUT_LIMIT = 6;

const PAGE_SIZE = 15;
const EMPTY_QUEUES: QueueSummaryFull[] = [];
const EMPTY_BUSY: Set<string> = new Set();
const NAME_COLLATOR = new Intl.Collator(undefined);

/**
 * All queues with per-state counts and inline pause/resume. Backed by a single
 * `GET /queues/summary` call per poll (not an N-queue fan-out), then filtered
 * and paginated client-side. Pause is the first thing you reach for in an
 * incident, so it lives on every row.
 */
export function QueuesOverview() {
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<QueueSortKey | null>(null);
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  // Filters, sorting, and pagination are only different views of the same queue
  // registry. Keep one action scope so changing the view cannot unlock a second
  // pause-all/resume-all fan-out while the first is still in flight.
  const actionGuard = useServerActionGuard('queues-overview');
  const [busy, setBusy] = useScopedState<Set<string>>(actionGuard.scopeKey, EMPTY_BUSY);
  const [bulkBusy, setBulkBusy] = useScopedState(actionGuard.scopeKey, false);
  const [msg, setMsg] = useScopedState<{ ok: boolean; text: string } | null>(
    actionGuard.scopeKey,
    null
  );
  const [pageState, setPageState] = useState(() => ({ scopeKey: actionGuard.scopeKey, page: 0 }));
  const page = pageState.scopeKey === actionGuard.scopeKey ? pageState.page : 0;
  const setPage = useCallback(
    (nextPage: number) => setPageState({ scopeKey: actionGuard.scopeKey, page: nextPage }),
    [actionGuard.scopeKey]
  );

  const searchRef = useRef<HTMLInputElement>(null);
  const { data, error, loading, refetch } = usePolledData((signal) => bq.queuesSummary(signal), []);
  usePageShortcuts({ searchRef, onRefresh: refetch });
  const all = data ?? EMPTY_QUEUES;

  // Header click cycles desc → asc → off (back to the alphabetical default).
  const cycleSort = (k: QueueSortKey) => {
    if (sortCol !== k) {
      setSortCol(k);
      setSortDir('desc');
    } else if (sortDir === 'desc') {
      setSortDir('asc');
    } else {
      setSortCol(null);
    }
    setPage(0);
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = term ? all.filter((q) => q.name.toLowerCase().includes(term)) : all;
    const dir = sortDir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (sortCol) {
        const diff = dir * (a.counts[sortCol] - b.counts[sortCol]);
        if (diff !== 0) return diff;
      }
      return NAME_COLLATOR.compare(a.name, b.name);
    });
  }, [all, search, sortCol, sortDir]);

  const totals = useMemo(
    () =>
      all.reduce(
        (a, q) => {
          a.waiting += q.counts.waiting;
          a.prioritized += q.counts.prioritized;
          a.active += q.counts.active;
          a.failed += q.counts.failed;
          a.paused += q.paused ? 1 : 0;
          return a;
        },
        { waiting: 0, prioritized: 0, active: 0, failed: 0, paused: 0 }
      ),
    [all]
  );

  // Clamp the page if the filter shrank the list below the current offset.
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const rows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const toggle = async (q: QueueSummaryFull) => {
    const lease = actionGuard.begin(`queue:${q.name}`);
    if (!lease) return;
    setBusy((s) => new Set(s).add(q.name));
    setMsg(null);
    try {
      const response = await (q.paused ? bq.resume(q.name) : bq.pause(q.name));
      assertSuccessfulMutationResponse(response, q.paused ? 'Resume queue' : 'Pause queue');
      if (!lease.isCurrent()) return;
      setMsg({ ok: true, text: `${q.name} ${q.paused ? 'resumed' : 'paused'} ✓` });
      void refetch();
    } catch (e) {
      if (!lease.isCurrent()) return;
      setMsg({ ok: false, text: (e as Error).message });
      toast.error(`Failed to ${q.paused ? 'resume' : 'pause'} ${q.name}`, (e as Error).message);
    } finally {
      if (lease.finish()) {
        setBusy((s) => {
          const n = new Set(s);
          n.delete(q.name);
          return n;
        });
      }
    }
  };

  // Freeze or unfreeze every queue in one action — the first reflex during an
  // incident/deploy. Fans out over the current summary, skipping queues already
  // in the target state; tolerates per-queue failures.
  const bulkToggle = async (target: 'pause' | 'resume') => {
    const targets = all.filter((q) => (target === 'pause' ? !q.paused : q.paused));
    if (targets.length === 0) {
      toast.info(`No queues to ${target}`);
      return;
    }
    if (!window.confirm(`${target === 'pause' ? 'Pause' : 'Resume'} ${targets.length} queue(s)?`))
      return;
    const lease = actionGuard.begin(['bulk', ...all.map((queue) => `queue:${queue.name}`)]);
    if (!lease) return;
    setBulkBusy(true);
    setMsg(null);
    try {
      const results = await settledPool(targets, FANOUT_LIMIT, async (queue) => {
        // Do not let a pool worker start its next request after a connection or
        // rendered-view retarget invalidated this bulk lease.
        if (!lease.isCurrent()) throw new Error('Queue action target changed');
        const response =
          target === 'pause' ? await bq.pause(queue.name) : await bq.resume(queue.name);
        assertSuccessfulMutationResponse(
          response,
          `${target === 'pause' ? 'Pause' : 'Resume'} ${queue.name}`
        );
      });
      if (!lease.isCurrent()) return;
      const failures = results.filter((r) => r.status === 'rejected').length;
      const text = `${target === 'pause' ? 'Paused' : 'Resumed'} ${targets.length - failures}/${targets.length} queues${
        failures ? `, ${failures} failed` : ''
      }`;
      setMsg({ ok: failures === 0, text });
      if (failures === 0) toast.success(text);
      else toast.error(text);
      void refetch();
    } finally {
      if (lease.finish()) setBulkBusy(false);
    }
  };

  if (loading && !data && !error) return <LoadingState label="Loading queues…" />;
  if (error && !data) {
    return (
      <div>
        <PageHeader title="Queues" description="Queue inventory unavailable" />
        <ErrorState error={error} onRetry={refetch} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Queues"
        description={data ? `${all.length} queues` : 'Queue inventory unavailable'}
        live={!!data && !error}
        actions={
          all.length > 0 ? (
            <>
              <Button
                variant="warning"
                size="sm"
                disabled={bulkBusy || busy.size > 0 || totals.paused >= all.length}
                onClick={() => bulkToggle('pause')}
              >
                <IconPause className="size-3.5" /> Pause all
              </Button>
              <Button
                variant="success"
                size="sm"
                disabled={bulkBusy || busy.size > 0 || totals.paused === 0}
                onClick={() => bulkToggle('resume')}
              >
                <IconPlay className="size-3.5" /> Resume all
              </Button>
            </>
          ) : undefined
        }
      />

      {error && (
        <OfflineBanner
          message="Queue refresh failed — showing the last successful inventory."
          onRetry={refetch}
        />
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <StatCard label="Waiting" value={formatNumber(totals.waiting)} tone="amber" compact />
        <StatCard
          label="Prioritized"
          value={formatNumber(totals.prioritized)}
          tone="amber"
          compact
        />
        <StatCard label="Active" value={formatNumber(totals.active)} tone="blue" compact />
        <StatCard
          label="Failed"
          value={formatNumber(totals.failed)}
          tone={totals.failed ? 'red' : 'default'}
          compact
        />
        <StatCard
          label="Paused"
          value={formatNumber(totals.paused)}
          tone={totals.paused ? 'amber' : 'default'}
          compact
        />
      </div>

      <SearchInput
        inputRef={searchRef}
        value={search}
        onChange={(value) => {
          setSearch(value);
          setPage(0);
        }}
        placeholder="Search queues…"
        aria-label="Filter queues"
        clearLabel="Clear queue filter"
        name="queue-filter"
        autoComplete="off"
        wrapperClassName="mb-4 max-w-sm"
      />

      {msg && (
        <div role="status" className={cn('mb-3 text-sm', msg.ok ? 'text-success' : 'text-danger')}>
          {msg.text}
        </div>
      )}

      <QueuesTable
        rows={rows}
        hasData={!!data}
        error={error}
        search={search}
        sortCol={sortCol}
        sortDir={sortDir}
        bulkBusy={bulkBusy}
        busy={busy}
        onSort={cycleSort}
        onToggle={(queue) => void toggle(queue)}
      />

      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={filtered.length}
        onPageChange={setPage}
        label="queues"
      />
    </div>
  );
}
