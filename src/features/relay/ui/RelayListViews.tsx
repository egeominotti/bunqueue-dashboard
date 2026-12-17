import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/form';
import { Pagination } from '@/components/ui/Pagination';
import { cn } from '@/lib/cn';
import { formatBytes, formatDateTime, formatNumber, formatShortId } from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import type { RelayRepository, RelaySubscriptionFilter } from '../application/RelayRepository';
import {
  formatUntil,
  pageRange,
  RELAY_PAGE_SIZE,
  type SubscriptionFilterKind,
  subscriptionFilterOf,
} from '../domain/relayView';
import { cellClass, numericCellClass, RelayListState, RelayTable, rowClass } from './RelayTable';

interface ListProps {
  namespace: string;
  repository: RelayRepository;
}

/** Page state for one Relay list; the parent re-keys a view when its namespace or filter changes. */
function usePagedRelay<T>(
  load: (start: number, end: number, signal: AbortSignal) => Promise<T>,
  deps: unknown[]
) {
  const [page, setPage] = useState(0);
  const polled = usePolledData(
    async (signal) => {
      const { start, end } = pageRange(page);
      return { list: await load(start, end, signal), fetchedAt: Date.now() };
    },
    [...deps, page]
  );
  return { ...polled, page, setPage };
}

export function RelaySubscriptionsView({
  namespace,
  repository,
  filter,
  onFilterChange,
}: ListProps & {
  filter: RelaySubscriptionFilter | undefined;
  onFilterChange: (filter: RelaySubscriptionFilter | undefined) => void;
}) {
  const [kind, setKind] = useState<SubscriptionFilterKind>(
    filter ? ('nodeId' in filter ? 'node' : 'pattern') : 'all'
  );
  const [draft, setDraft] = useState(
    filter ? ('nodeId' in filter ? filter.nodeId : filter.pattern) : ''
  );
  const { data, error, loading, refetch, page, setPage } = usePagedRelay(
    (start, end, signal) => repository.subscriptions(namespace, filter, start, end, signal),
    [namespace, repository, filter ? JSON.stringify(filter) : '']
  );
  const rows = data?.list.items ?? [];
  return (
    <div className="space-y-3">
      <form
        className="flex flex-wrap items-center gap-2"
        aria-label="Filter Relay subscriptions"
        onSubmit={(event) => {
          event.preventDefault();
          onFilterChange(subscriptionFilterOf(kind, draft));
        }}
      >
        <Select
          aria-label="Filter by"
          className="w-40"
          value={kind}
          onChange={(event) => setKind(event.target.value as SubscriptionFilterKind)}
        >
          <option value="all">All subscriptions</option>
          <option value="node">Node ID</option>
          <option value="pattern">Exact pattern</option>
        </Select>
        <Input
          aria-label="Filter value"
          name="relay-subscription-filter"
          className="w-72"
          disabled={kind === 'all'}
          placeholder={kind === 'pattern' ? 'orders.*.created' : 'Node ID'}
          value={kind === 'all' ? '' : draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button size="sm" type="submit">
          Apply
        </Button>
      </form>
      <RelayListState
        loaded={data !== null}
        loading={loading}
        error={error}
        empty={rows.length === 0 && page === 0}
        emptyTitle={
          filter ? 'No subscriptions match this filter' : 'No subscriptions in this namespace'
        }
        emptyHint={
          filter ? 'A pattern filter matches the stored pattern exactly, not topics.' : undefined
        }
        onRetry={refetch}
      >
        <RelayTable
          label={`Relay subscriptions in ${namespace}`}
          headers={['Node', 'Endpoint', 'Pattern']}
        >
          {rows.map((row) => (
            <tr
              key={`${row.nodeId}\u0000${row.endpointId}\u0000${row.pattern}`}
              className={rowClass}
            >
              <td className={cn(cellClass, 'font-mono text-muted')} title={row.nodeId}>
                {formatShortId(row.nodeId)}
              </td>
              <td className={cn(cellClass, 'font-mono text-muted')}>{row.endpointId}</td>
              <td className={cn(cellClass, 'font-mono text-cyan')}>{row.pattern}</td>
            </tr>
          ))}
        </RelayTable>
        <Pagination
          page={page}
          pageSize={RELAY_PAGE_SIZE}
          hasNext={data?.list.page.hasMore}
          onPageChange={setPage}
          label="subscriptions"
        />
      </RelayListState>
    </div>
  );
}

export function RelayPatternsView({
  namespace,
  repository,
  onShowSubscriptions,
}: ListProps & { onShowSubscriptions: (pattern: string) => void }) {
  const { data, error, loading, refetch, page, setPage } = usePagedRelay(
    (start, end, signal) => repository.patterns(namespace, start, end, signal),
    [namespace, repository]
  );
  const rows = data?.list.items ?? [];
  return (
    <RelayListState
      loaded={data !== null}
      loading={loading}
      error={error}
      empty={rows.length === 0 && page === 0}
      emptyTitle="No subscription patterns in this namespace"
      onRetry={refetch}
    >
      <RelayTable
        label={`Relay patterns in ${namespace}`}
        headers={['Pattern', { label: 'Subscriptions', numeric: true }]}
      >
        {rows.map((row) => (
          <tr key={row.pattern} className={rowClass}>
            <td className={cn(cellClass, 'font-mono text-cyan')}>{row.pattern}</td>
            <td className={numericCellClass}>
              <button
                type="button"
                onClick={() => onShowSubscriptions(row.pattern)}
                aria-label={`Show subscriptions with pattern ${row.pattern}`}
                className="rounded-sm font-semibold text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {formatNumber(row.subscriptions)}
              </button>
            </td>
          </tr>
        ))}
      </RelayTable>
      <Pagination
        page={page}
        pageSize={RELAY_PAGE_SIZE}
        hasNext={data?.list.page.hasMore}
        onPageChange={setPage}
        label="patterns"
      />
    </RelayListState>
  );
}

export function RelayRetainedView({ namespace, repository }: ListProps) {
  const { data, error, loading, refetch, page, setPage } = usePagedRelay(
    (start, end, signal) => repository.retained(namespace, start, end, signal),
    [namespace, repository]
  );
  const rows = data?.list.items ?? [];
  const now = data?.fetchedAt ?? 0;
  return (
    <RelayListState
      loaded={data !== null}
      loading={loading}
      error={error}
      empty={rows.length === 0 && page === 0}
      emptyTitle="No retained messages in this namespace"
      emptyHint="A message is retained when it is published with a retain time, until that time passes."
      onRetry={refetch}
    >
      <RelayTable
        label={`Relay retained messages in ${namespace}`}
        headers={['Topic', 'Published', 'Expires', { label: 'Size', numeric: true }, 'Preview']}
      >
        {rows.map((row) => (
          <tr key={row.topic} className={rowClass}>
            <td className={cellClass}>
              <div className="font-mono font-semibold text-cyan">{row.topic}</div>
              <div className="font-mono text-[0.714rem] text-faint">{row.mid}</div>
            </td>
            <td className={cn(cellClass, 'whitespace-nowrap text-muted tnum')}>
              {formatDateTime(row.ts)}
            </td>
            <td
              className={cn(cellClass, 'whitespace-nowrap text-muted tnum')}
              title={formatDateTime(row.expiresAt)}
            >
              {formatUntil(row.expiresAt, now)}
            </td>
            <td className={numericCellClass}>{formatBytes(row.bytes)}</td>
            <td className={cellClass}>
              <pre className="max-h-24 max-w-[32rem] overflow-auto whitespace-pre-wrap break-all font-mono text-[0.714rem] text-muted">
                {row.preview}
              </pre>
              {row.truncated && (
                <div className="mt-1 text-[0.714rem] text-warning">
                  Preview shows the first {formatNumber(data?.list.previewChars)} characters.
                </div>
              )}
            </td>
          </tr>
        ))}
      </RelayTable>
      <Pagination
        page={page}
        pageSize={RELAY_PAGE_SIZE}
        hasNext={data?.list.page.hasMore}
        onPageChange={setPage}
        label="retained messages"
      />
    </RelayListState>
  );
}
