import { useCallback, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { IconButton } from '@/components/ui/Button';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { IconCron, IconTrash } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { api } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/format';
import { confirmAction } from '@/lib/governance';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { assertSuccessfulMutationResponse, useServerActionGuard } from '@/lib/useServerActionGuard';
import { parseClassicCrons } from './classicPayloads';
import { cronEnded } from './control/cron/CronTable';

const PAGE_SIZE = 15;
const EMPTY_REMOVING: Set<string> = new Set();

export function Cron() {
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const { data, error, loading, refetch } = usePolledData(
    async (signal) => parseClassicCrons(await api.crons(signal)),
    []
  );

  const crons = data?.crons ?? [];
  const [pageState, setPageState] = useState({ conn: connKey, page: 0 });
  const page = pageState.conn === connKey ? pageState.page : 0;
  const setPage = useCallback(
    (next: number) => setPageState({ conn: connKey, page: next }),
    [connKey]
  );
  const pageCount = Math.max(1, Math.ceil(crons.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const actionGuard = useServerActionGuard('classic-cron');
  const [actionError, setActionError] = useScopedState<string | null>(actionGuard.scopeKey, null);
  const [removing, setRemoving] = useScopedState<Set<string>>(actionGuard.scopeKey, EMPTY_REMOVING);

  const remove = async (name: string) => {
    if (!confirmAction(`Delete cron "${name}"?`)) return;
    const lease = actionGuard.begin(`delete:${name}`);
    if (!lease) return;
    setActionError(null);
    setRemoving((current) => new Set(current).add(name));
    try {
      const response = await api.deleteCron(name);
      assertSuccessfulMutationResponse(response, 'Delete cron');
      if (!lease.isCurrent()) return;
      await refetch();
    } catch (actionFailure) {
      if (lease.isCurrent()) {
        setActionError(`Delete failed: ${(actionFailure as Error).message}`);
      }
    } finally {
      if (lease.finish()) {
        setRemoving((current) => {
          const next = new Set(current);
          next.delete(name);
          return next;
        });
      }
    }
  };

  return (
    <div>
      {error && data && (
        <OfflineBanner
          message="Cron refresh failed — showing the last successful schedule list."
          onRetry={refetch}
        />
      )}
      <PageHeader
        title="Cron Jobs"
        description={data ? `${crons.length} scheduled` : 'Schedule inventory unavailable'}
        live={!!data && !error}
      />
      {actionError && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {actionError}
        </p>
      )}

      {error && !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : loading && !data ? (
        <LoadingState label="Loading cron jobs…" />
      ) : crons.length === 0 ? (
        <EmptyState
          icon={<IconCron />}
          title="No scheduled jobs"
          hint="Repeatable jobs created with upsertJobScheduler appear here."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[0.786rem] uppercase tracking-wider text-faint">
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-5 py-3 font-medium">Queue</th>
                  <th className="px-5 py-3 font-medium">Schedule</th>
                  <th className="px-5 py-3 font-medium">Next Run</th>
                  <th className="px-5 py-3 text-right font-medium">Runs</th>
                  <th className="w-12 px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {crons.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE).map((c) => (
                  <tr
                    key={c.name}
                    className="border-b border-line last:border-0 hover:bg-surface-2/40"
                  >
                    <td className="px-5 py-3 font-medium text-fg">{c.name}</td>
                    <td className="px-5 py-3 font-mono text-xs text-muted">{c.queue ?? '—'}</td>
                    <td className="px-5 py-3 font-mono text-xs text-muted">
                      {c.schedule ?? (c.repeatEvery ? `every ${c.repeatEvery}ms` : '—')}
                    </td>
                    <td className="px-5 py-3 text-faint">
                      {c.nextRun && c.nextRun > 0
                        ? formatDateTime(c.nextRun)
                        : cronEnded(c)
                          ? 'Ended'
                          : '—'}
                    </td>
                    <td className="px-5 py-3 text-right tnum text-muted">
                      {formatNumber(c.executions ?? 0)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <IconButton
                        aria-label={`Delete cron ${c.name}`}
                        disabled={removing.has(c.name)}
                        onClick={() => remove(c.name)}
                      >
                        <IconTrash className="size-3.5" />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            pageSize={PAGE_SIZE}
            total={crons.length}
            onPageChange={setPage}
            label="crons"
          />
        </>
      )}
    </div>
  );
}
