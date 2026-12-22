import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { IconWorkers } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { StatCard } from '@/components/ui/StatCard';
import { bq } from '@/lib/bq';
import type { WorkerFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { confirmAction } from '@/lib/governance';
import { usePageShortcuts } from '@/lib/usePageShortcuts';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { assertSuccessfulMutationResponse, useServerActionGuard } from '@/lib/useServerActionGuard';
import { STALE_EXPLAINER, type Sort, type SortKey, WorkersTable } from './workers/WorkersTable';

const PAGE_SIZE = 100;
const EMPTY_WORKERS: WorkerFull[] = [];
const EMPTY_BUSY_IDS: Set<string> = new Set();
type WorkersData = Awaited<ReturnType<typeof bq.workers>>['data'];
const QUARANTINE_PAGE_SIZE = 20;
const EMPTY_QUARANTINED: NonNullable<WorkersData['quarantinedWorkers']> = [];

function readConcurrencySlots(stats: unknown, workers: WorkerFull[]): number {
  if (stats && typeof stats === 'object' && !Array.isArray(stats)) {
    const slots = (stats as { concurrencySlots?: unknown }).concurrencySlots;
    if (typeof slots === 'number' && Number.isFinite(slots)) return slots;
  }
  return workers.reduce((total, w) => total + (w.status === 'active' ? w.concurrency : 0), 0);
}

export function WorkersPro() {
  const searchRef = useRef<HTMLInputElement>(null);
  const { data, error, loading, refetch } = usePolledData(async (signal) => {
    const r = await bq.workers(signal);
    return r.data;
  }, []);
  usePageShortcuts({ searchRef, onRefresh: refetch });
  const actionGuard = useServerActionGuard('workers-pro');
  const [busyIds, setBusyIds] = useScopedState<Set<string>>(actionGuard.scopeKey, EMPTY_BUSY_IDS);
  const [msg, setMsg] = useScopedState<{ ok: boolean; text: string } | null>(
    actionGuard.scopeKey,
    null
  );
  const [sort, setSort] = useState<Sort | null>(null);
  const [search, setSearch] = useScopedState(actionGuard.scopeKey, '');

  const workers = data?.workers ?? EMPTY_WORKERS;
  const quarantinedWorkers = data?.quarantinedWorkers ?? EMPTY_QUARANTINED;
  const [quarantinePage, setQuarantinePage] = useState(0);
  const concurrencySlots = useMemo(
    () => readConcurrencySlots(data?.stats, workers),
    [data?.stats, workers]
  );
  const { activeWorkers, staleWorkers, activeJobs } = useMemo(() => {
    let active = 0;
    let jobs = 0;
    for (const worker of workers) {
      if (worker.status === 'active') active += 1;
      jobs += worker.activeJobs ?? 0;
    }
    return { activeWorkers: active, staleWorkers: workers.length - active, activeJobs: jobs };
  }, [workers]);

  const sorted = useMemo(
    () =>
      sort
        ? [...workers].sort((a, b) => {
            const va = sort.key === 'failed' ? (a.failedJobs ?? 0) : (a.lastSeen ?? 0);
            const vb = sort.key === 'failed' ? (b.failedJobs ?? 0) : (b.lastSeen ?? 0);
            return sort.dir === 'asc' ? va - vb : vb - va;
          })
        : workers,
    [workers, sort]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term
      ? sorted.filter((worker) =>
          [worker.name, worker.id, worker.hostname, worker.status, ...worker.queues].some((value) =>
            value.toLowerCase().includes(term)
          )
        )
      : sorted;
  }, [sorted, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const maxPage = Math.max(0, pageCount - 1);
  const [page, setPage] = useScopedState(actionGuard.scopeKey, 0);
  if (page > maxPage) setPage(maxPage);
  const safePage = Math.min(page, maxPage);
  const rows = useMemo(
    () => filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filtered, safePage]
  );

  if (loading && !data && !error) return <LoadingState label="Loading workers…" />;
  if (error && !data) {
    return (
      <div>
        <PageHeader title="Workers" description="Worker inventory is unavailable." />
        <ErrorState error={error} onRetry={refetch} />
      </div>
    );
  }

  const toggleSort = (key: SortKey) => {
    setPage(0);
    setSort((s) =>
      s?.key === key ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }
    );
  };

  const removeStaleRegistration = async (id: string) => {
    if (
      !confirmAction(
        `Remove the stale registry record for worker "${id}"? This does not stop the worker process. Continue only after confirming that process is stopped; Bunqueue workers do not automatically re-register after their heartbeat record is removed.`
      )
    )
      return;
    const lease = actionGuard.begin(`worker:${id}`);
    if (!lease) return;
    setBusyIds((s) => new Set(s).add(id));
    setMsg(null);
    try {
      const response = await bq.unregisterWorker(id);
      assertSuccessfulMutationResponse(response, 'Remove stale worker registry record');
      if (!lease.isCurrent()) return;
      setMsg({ ok: true, text: `Removed stale registry record for ${id} ✓` });
      void refetch();
    } catch (e) {
      if (!lease.isCurrent()) return;
      setMsg({ ok: false, text: `Removal failed: ${(e as Error).message}` });
    } finally {
      if (lease.finish()) {
        setBusyIds((s) => {
          const n = new Set(s);
          n.delete(id);
          return n;
        });
      }
    }
  };

  return (
    <div>
      <PageHeader
        title="Workers"
        description="Registered workers and their throughput."
        live={!!data && !error}
      />
      {error && (
        <OfflineBanner
          message="Worker refresh failed — showing the last successful inventory."
          onRetry={refetch}
        />
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Total"
          value={formatNumber(workers.length + quarantinedWorkers.length)}
          compact
        />
        <StatCard label="Active" value={formatNumber(activeWorkers)} tone="green" compact />
        <div title={STALE_EXPLAINER} className="grid">
          <StatCard
            label="Stale"
            value={formatNumber(staleWorkers)}
            tone={staleWorkers ? 'amber' : 'default'}
            compact
          />
        </div>
        <StatCard label="Concurrency Slots" value={formatNumber(concurrencySlots)} compact />
        <StatCard label="Active Jobs" value={formatNumber(activeJobs)} tone="blue" compact />
        <StatCard
          label="Quarantined"
          value={formatNumber(quarantinedWorkers.length)}
          tone={quarantinedWorkers.length ? 'red' : 'default'}
          compact
        />
      </div>

      {quarantinedWorkers.length > 0 && (
        <div role="alert" className="mb-4 rounded-lg border border-danger/30 bg-danger/5 p-4">
          <p className="text-sm font-medium text-danger">
            {quarantinedWorkers.length} worker registration(s) contain values accepted by Bunqueue
            but unsafe to render. Healthy workers remain available below.
          </p>
          <p className="mt-1 text-xs text-muted">
            Their status and active-job count are unknown, so this dashboard will not offer the
            registry-only removal action for them.
          </p>
          <ul className="mt-2 space-y-1 text-xs text-muted">
            {quarantinedWorkers
              .slice(
                quarantinePage * QUARANTINE_PAGE_SIZE,
                (quarantinePage + 1) * QUARANTINE_PAGE_SIZE
              )
              .map((issue) => (
                <li key={`${issue.index}:${issue.id ?? 'unknown'}`} className="truncate font-mono">
                  #{issue.index + 1} {issue.id ?? '(unaddressable id)'} — {issue.reason}
                </li>
              ))}
          </ul>
          <Pagination
            page={quarantinePage}
            pageSize={QUARANTINE_PAGE_SIZE}
            total={quarantinedWorkers.length}
            onPageChange={setQuarantinePage}
            label="quarantined registrations"
          />
        </div>
      )}

      {msg && (
        <div
          role={msg.ok ? 'status' : 'alert'}
          className={cn('mb-3 text-sm', msg.ok ? 'text-success' : 'text-danger')}
        >
          {msg.text}
        </div>
      )}

      {workers.length > 0 && (
        <SearchInput
          inputRef={searchRef}
          aria-label="Search workers"
          clearLabel="Clear worker search"
          name="workers-search"
          autoComplete="off"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(0);
          }}
          placeholder="Search workers, queues or hosts…"
          wrapperClassName="mb-4 max-w-sm"
        />
      )}

      {workers.length === 0 ? (
        <EmptyState
          icon={<IconWorkers />}
          title={quarantinedWorkers.length ? 'No renderable workers' : 'No workers registered'}
          hint={
            quarantinedWorkers.length
              ? 'Malformed registrations are isolated above instead of taking down the inventory.'
              : 'Workers appear here once they connect and register with the server.'
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<IconWorkers />}
          title="No workers match your search"
          hint="Try a different name, ID, queue, host, or status."
          action={
            <Button
              size="sm"
              onClick={() => {
                setSearch('');
                setPage(0);
              }}
            >
              Clear search
            </Button>
          }
        />
      ) : (
        <>
          <WorkersTable
            rows={rows}
            sort={sort}
            busyIds={busyIds}
            onSort={toggleSort}
            onRemove={(id) => void removeStaleRegistration(id)}
          />
          <Pagination
            page={safePage}
            pageSize={PAGE_SIZE}
            total={filtered.length}
            onPageChange={setPage}
            label="workers"
          />
        </>
      )}
    </div>
  );
}
