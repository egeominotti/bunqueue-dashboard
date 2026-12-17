import { useState } from 'react';
import { SegmentedControl } from '@/components/ui/form';
import { formatNumber } from '@/lib/format';
import type {
  RelayCounts,
  RelayRepository,
  RelaySubscriptionFilter,
} from '../application/RelayRepository';
import { RELAY_VIEWS, type RelayView } from '../domain/relayView';
import { RelayPatternsView, RelayRetainedView, RelaySubscriptionsView } from './RelayListViews';
import { RelayNodesView } from './RelayNodesView';

/** One namespace: a read-only table per Relay view, switched in place. */
export function RelayNamespaceDetail({
  namespace,
  counts,
  repository,
}: {
  namespace: string;
  counts: RelayCounts;
  repository: RelayRepository;
}) {
  const [view, setView] = useState<RelayView>('nodes');
  const [filter, setFilter] = useState<RelaySubscriptionFilter | undefined>(undefined);
  const showSubscriptions = (next: RelaySubscriptionFilter) => {
    setFilter(next);
    setView('subscriptions');
  };
  return (
    <section aria-labelledby="relay-namespace-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-2">
        <div className="min-w-0">
          <h2
            id="relay-namespace-title"
            className="truncate text-xs font-bold uppercase tracking-wider text-fg"
            title={namespace}
          >
            Namespace <span className="font-mono normal-case text-cyan">{namespace}</span>
          </h2>
          <p className="mt-0.5 text-[0.786rem] text-faint tnum">
            {formatNumber(counts.nodes)} nodes · {formatNumber(counts.subscriptions)} subscriptions
            · {formatNumber(counts.patterns)} patterns · {formatNumber(counts.retained)} retained
          </p>
        </div>
        <SegmentedControl
          label="Relay view"
          options={RELAY_VIEWS}
          value={view}
          onChange={setView}
        />
      </div>
      {view === 'nodes' && (
        <RelayNodesView
          namespace={namespace}
          repository={repository}
          onShowSubscriptions={(nodeId) => showSubscriptions({ nodeId })}
        />
      )}
      {view === 'subscriptions' && (
        <RelaySubscriptionsView
          key={filter ? JSON.stringify(filter) : 'all'}
          namespace={namespace}
          repository={repository}
          filter={filter}
          onFilterChange={setFilter}
        />
      )}
      {view === 'patterns' && (
        <RelayPatternsView
          namespace={namespace}
          repository={repository}
          onShowSubscriptions={(pattern) => showSubscriptions({ pattern })}
        />
      )}
      {view === 'retained' && <RelayRetainedView namespace={namespace} repository={repository} />}
    </section>
  );
}
