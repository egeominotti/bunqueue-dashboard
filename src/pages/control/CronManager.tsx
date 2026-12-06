import { useMemo } from 'react';
import { toast } from '@/components/dashboard/stores/toastStore';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { IconCron } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { bq } from '@/lib/bq';
import type { CronFull } from '@/lib/bqTypes';
import { confirmAction } from '@/lib/governance';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { useServerActionGuard } from '@/lib/useServerActionGuard';
import { CronForm } from './cron/CronForm';
import { CRON_PAGE_SIZE, CronTable } from './cron/CronTable';
import { useClampedPage } from './cron/hooks';
import { assertCronDeleteResponse, assertCronNameAvailable } from './cron/model';

export { useClampedPage, useTransientFlag } from './cron/hooks';
export type { CronFormValues } from './cron/model';
export {
  assertCronCreateResponse,
  assertCronDeleteResponse,
  assertCronNameAvailable,
  buildCronBody,
  existingCronNameError,
} from './cron/model';

const EMPTY_CRONS: CronFull[] = [];
const EMPTY_REMOVING: Set<string> = new Set();

export function CronManager() {
  const { data, error, loading, refetch } = usePolledData((signal) => bq.crons(signal), []);
  const { data: queueSummary } = usePolledData((signal) => bq.queuesSummary(signal), [], {
    intervalMs: 30_000,
  });
  const crons = data?.crons ?? EMPTY_CRONS;
  const queueNames = useMemo(() => (queueSummary ?? []).map((queue) => queue.name), [queueSummary]);
  const existingNames = useMemo(() => new Set(crons.map((cron) => cron.name)), [crons]);
  const pageCount = Math.max(1, Math.ceil(crons.length / CRON_PAGE_SIZE));
  const [safePage, setPage] = useClampedPage(pageCount);
  const actionGuard = useServerActionGuard('cron-manager');
  const [actionError, setActionError] = useScopedState<string | null>(actionGuard.scopeKey, null);
  const [removing, setRemoving] = useScopedState<Set<string>>(actionGuard.scopeKey, EMPTY_REMOVING);

  const remove = async (name: string) => {
    if (
      !confirmAction(
        `Delete cron "${name}"? It will not be recreated automatically; creating a replacement is a separate action.`
      )
    ) {
      return;
    }
    const lease = actionGuard.begin(`cron:${name}`);
    if (!lease) return;
    setActionError(null);
    setRemoving((current) => new Set(current).add(name));
    try {
      assertCronDeleteResponse(await bq.deleteCron(name));
      if (!lease.isCurrent()) return;
      toast.success('Cron deleted', name);
      void refetch();
    } catch (caught) {
      if (!lease.isCurrent()) return;
      setActionError((caught as Error).message);
      toast.error('Delete cron failed', (caught as Error).message);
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
        title="Cron Manager"
        description="Submit explicitly acknowledged schedule upserts and manage repeatable jobs."
        live={Boolean(data) && !error}
      />
      {actionError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-2 text-sm text-danger"
        >
          {actionError}
        </div>
      )}

      <Card className="mb-6">
        <CardHeader title="Create schedule via upstream upsert" />
        <CronForm
          existingNames={existingNames}
          queueNames={queueNames}
          onCreate={async (body, isCurrent) => {
            const latest = await bq.crons();
            if (!isCurrent()) throw new Error('Cron creation target changed during preflight');
            assertCronNameAvailable(latest, body.name);
            return bq.createCron(body);
          }}
          onAccepted={refetch}
          beginCreate={(name) => actionGuard.begin(`cron:${name}`)}
          scopeKey={actionGuard.scopeKey}
        />
      </Card>

      {error && !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : loading && !data ? (
        <LoadingState label="Loading crons…" />
      ) : crons.length === 0 ? (
        <EmptyState icon={<IconCron />} title="No scheduled jobs" hint="Submit one above." />
      ) : (
        <CronTable
          crons={crons}
          page={safePage}
          removing={removing}
          onPageChange={setPage}
          onRemove={(name) => void remove(name)}
        />
      )}
    </div>
  );
}
