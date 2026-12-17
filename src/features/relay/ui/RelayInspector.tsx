import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { IconArrowRight, IconRefresh } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { bq } from '@/lib/bq';
import { usePolledData } from '@/lib/usePolledData';
import type { RelayRepository } from '../application/RelayRepository';
import { pageRange } from '../domain/relayView';
import { bqRelayRepository } from '../infrastructure/bqRelayRepository';
import { RelayNamespaceDetail } from './RelayNamespaceDetail';
import { RelayNamespacePicker } from './RelayNamespacePicker';
import { RelayFailure } from './RelayTable';

/** Read-only inspector for Bunqueue's native Relay topic broker. */
export function RelayInspector({
  repository = bqRelayRepository,
}: {
  repository?: RelayRepository;
}) {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error, loading, refetch } = usePolledData(
    (signal) => {
      const { start, end } = pageRange(page);
      return repository.overview(start, end, signal);
    },
    [page, repository]
  );
  const namespaces = data?.namespaces ?? [];
  // Keep the operator's choice while it is on this page; otherwise show the first namespace.
  const active = namespaces.find((entry) => entry.namespace === selected) ?? namespaces[0] ?? null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Relay"
        description="Read-only view of Bunqueue Relay namespaces, nodes, subscriptions and retained messages."
        live={Boolean(data) && !error}
        actions={
          <Button size="sm" onClick={() => void refetch()} disabled={loading && !data}>
            <IconRefresh className="size-3.5" /> Refresh
          </Button>
        }
      />
      {error && data && (
        <OfflineBanner
          message="Relay refresh failed: showing the last loaded namespaces."
          onRetry={refetch}
        />
      )}
      {!data && loading && <LoadingState label="Loading Relay namespaces…" />}
      {!data && error && <RelayFailure error={error} onRetry={refetch} agentBase={bq.agentBase} />}
      {data &&
        (data.total === 0 ? (
          <EmptyState
            icon={<IconArrowRight />}
            title="No active Relay namespaces"
            hint="A namespace appears once a Relay client registers a node in it or publishes a retained message there."
          />
        ) : (
          <>
            <RelayNamespacePicker
              overview={data}
              active={active?.namespace ?? null}
              page={page}
              onSelect={setSelected}
              onPageChange={setPage}
            />
            {active && (
              <RelayNamespaceDetail
                key={active.namespace}
                namespace={active.namespace}
                counts={active.counts}
                repository={repository}
              />
            )}
          </>
        ))}
    </div>
  );
}
