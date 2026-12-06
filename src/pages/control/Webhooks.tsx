import { useEffect, useRef } from 'react';
import { toast } from '@/components/dashboard/stores/toastStore';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { IconLightning } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { bq } from '@/lib/bq';
import { confirmAction } from '@/lib/governance';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import {
  assertSuccessfulMutationResponse,
  type ServerActionLease,
  useServerActionGuard,
} from '@/lib/useServerActionGuard';
import { useClampedPage } from './cron/hooks';
import { WebhookForm } from './webhooks/WebhookForm';
import { WebhooksTable } from './webhooks/WebhooksTable';

export { useClampedPage } from './cron/hooks';
export { buildWebhookBody, displayWebhookUrl, isDeliverableUrl } from './webhooks/model';

const BUSY_WEBHOOK_MESSAGE =
  'Another webhook change is already in progress. Wait for it to finish and try again.';
const EMPTY_REMOVING: Set<string> = new Set();
const EMPTY_OPTIMISTIC: Record<string, { value: boolean; intent: symbol }> = {};

export function Webhooks() {
  const { data, error, loading, refetch } = usePolledData((signal) => bq.webhooks(signal), []);
  const webhooks = data?.data?.webhooks ?? [];
  const PAGE_SIZE = 15;
  const pageCount = Math.max(1, Math.ceil(webhooks.length / PAGE_SIZE));
  const [safePage, setPage] = useClampedPage(pageCount);

  const actionGuard = useServerActionGuard('webhooks');
  const [actErr, setActErr] = useScopedState<string | null>(actionGuard.scopeKey, null);
  const [removing, setRemoving] = useScopedState<Set<string>>(actionGuard.scopeKey, EMPTY_REMOVING);

  // Optimistic enable/disable: flip the switch immediately, then let the server
  // confirm. Each value carries its intent token: an older request's finally
  // may only remove its own override, never a newer click's value.
  const [optimistic, setOptimistic] = useScopedState<
    Record<string, { value: boolean; intent: symbol }>
  >(actionGuard.scopeKey, EMPTY_OPTIMISTIC);
  const toggleRuns = useRef(
    new Map<string, { desired: boolean; intent: symbol; lease: ServerActionLease }>()
  );

  // scopeKey is the connection lifecycle boundary.
  useEffect(() => {
    toggleRuns.current.clear();
  }, [actionGuard.scopeKey]);

  const remove = async (id: string) => {
    const lease = actionGuard.begin(['registry-write', `webhook:${id}`]);
    if (!lease) {
      setActErr(BUSY_WEBHOOK_MESSAGE);
      toast.info('Webhook action in progress', BUSY_WEBHOOK_MESSAGE);
      return;
    }
    setActErr(null);
    setRemoving((current) => new Set(current).add(id));
    try {
      const response = await bq.removeWebhook(id);
      assertSuccessfulMutationResponse(response, 'Remove webhook');
      if (!lease.isCurrent()) return;
      void refetch();
    } catch (e) {
      if (!lease.isCurrent()) return;
      // Surface the failure — a confirmed delete that silently no-ops reads as
      // success even though the row remains.
      setActErr((e as Error).message);
    } finally {
      if (lease.finish()) {
        setRemoving((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }
    }
  };

  const toggleEnabled = (id: string, next: boolean) => {
    // Keep one network writer per webhook. New clicks update the desired value
    // and are coalesced; a newer request is launched only after the previous
    // response, so an older server mutation can never finish last.
    const intent = Symbol('webhook-toggle');
    const active = toggleRuns.current.get(id);
    if (active) {
      active.desired = next;
      active.intent = intent;
      setOptimistic((current) => ({ ...current, [id]: { value: next, intent } }));
      return;
    }
    const lease = actionGuard.begin(`webhook:${id}`);
    if (!lease) {
      setActErr(BUSY_WEBHOOK_MESSAGE);
      toast.info('Webhook action in progress', BUSY_WEBHOOK_MESSAGE);
      return;
    }
    const run = { desired: next, intent, lease };
    toggleRuns.current.set(id, run);
    setOptimistic((current) => ({ ...current, [id]: { value: next, intent } }));

    void (async () => {
      // Release the lock on every exit (navigation, scope change, coalesced
      // loop end) — a leaked module-global lock keeps this row disabled.
      try {
        while (lease.isCurrent() && toggleRuns.current.get(id) === run) {
          const sentValue = run.desired;
          let error: Error | null = null;
          try {
            const response = await bq.setWebhookEnabled(id, sentValue);
            assertSuccessfulMutationResponse(response, 'Toggle webhook');
          } catch (caught) {
            error = caught instanceof Error ? caught : new Error(String(caught));
          }
          if (!lease.isCurrent() || toggleRuns.current.get(id) !== run) return;
          // If the desired state changed while this request was in flight, send
          // only the newest value. Intermediate clicks never reach the server.
          if (run.desired !== sentValue) continue;
          // Reconcile even after an error: the server may have committed the
          // write before the response was lost. The optimistic value stays in
          // place while this read completes, so it cannot visibly snap back.
          await refetch();
          if (!lease.isCurrent() || toggleRuns.current.get(id) !== run) return;
          // A click can arrive while the final refetch is in flight.
          if (run.desired !== sentValue) continue;
          toggleRuns.current.delete(id);
          const finalIntent = run.intent;
          setOptimistic((current) => {
            if (current[id]?.intent !== finalIntent) return current;
            const { [id]: _dropped, ...rest } = current;
            return rest;
          });
          if (error) toast.error('Webhook toggle failed', error.message);
          return;
        }
      } finally {
        lease.finish();
      }
    })();
  };

  return (
    <div>
      <PageHeader
        title="Webhooks"
        description="HTTP callbacks fired on job events."
        live={!!data && !error}
      />

      {error && data && (
        <OfflineBanner
          message="Webhook refresh failed — showing the last successful registry."
          onRetry={refetch}
        />
      )}
      {actErr && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-2 text-sm text-danger"
        >
          {actErr}
        </div>
      )}

      <Card className="mb-6">
        <CardHeader title="Add webhook" />
        <WebhookForm
          onAdd={(body) => bq.addWebhook(body)}
          onAccepted={() => void refetch()}
          beginAdd={() => actionGuard.begin(['registry-write', 'add'])}
          scopeKey={actionGuard.scopeKey}
        />
      </Card>

      {error && !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : loading && !data ? (
        <LoadingState label="Loading webhooks…" />
      ) : webhooks.length === 0 ? (
        <EmptyState
          icon={<IconLightning />}
          title="No webhooks"
          hint="Add one above to receive job-event callbacks."
        />
      ) : (
        <>
          <WebhooksTable
            rows={webhooks.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE)}
            optimistic={optimistic}
            removing={removing}
            onToggle={toggleEnabled}
            onRemove={(id, safeUrl) =>
              confirmAction(`Remove webhook for ${safeUrl}?`) && void remove(id)
            }
          />
          <Pagination
            page={safePage}
            pageSize={PAGE_SIZE}
            total={webhooks.length}
            onPageChange={setPage}
            label="webhooks"
          />
        </>
      )}
    </div>
  );
}
