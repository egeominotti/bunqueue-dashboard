import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Pagination } from '@/components/ui/Pagination';
import { StatusDot } from '@/components/ui/StatusBadge';
import { cn } from '@/lib/cn';
import { formatDateTime, formatNumber, formatRelativeTime, formatShortId } from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import type { RelayNode, RelayRepository } from '../application/RelayRepository';
import {
  formatSeconds,
  formatUntil,
  leaseState,
  nodeProcessFacts,
  pageRange,
  RELAY_PAGE_SIZE,
} from '../domain/relayView';
import { cellClass, numericCellClass, RelayListState, RelayTable, rowClass } from './RelayTable';

const HEADERS = [
  'Node',
  'Process',
  'Registered',
  'Lease',
  'Last heartbeat',
  { label: 'Backlog', numeric: true },
  { label: 'Dropped', numeric: true },
  { label: 'Subscriptions', numeric: true },
  'Streams',
] as const;

export function RelayNodesView({
  namespace,
  repository,
  onShowSubscriptions,
}: {
  namespace: string;
  repository: RelayRepository;
  onShowSubscriptions: (nodeId: string) => void;
}) {
  const [page, setPage] = useState(0);
  const [streamsOf, setStreamsOf] = useState<string | null>(null);
  const { data, error, loading, refetch } = usePolledData(
    async (signal) => {
      const { start, end } = pageRange(page);
      const list = await repository.nodes(namespace, start, end, signal);
      return { list, fetchedAt: Date.now() };
    },
    [namespace, page, repository]
  );
  const nodes = data?.list.items ?? [];
  return (
    <RelayListState
      loaded={data !== null}
      loading={loading}
      error={error}
      empty={nodes.length === 0 && page === 0}
      emptyTitle="No nodes in this namespace"
      emptyHint="A node appears when a Relay client registers here, and leaves when it closes or its expired lease is swept."
      onRetry={refetch}
    >
      <RelayTable label={`Relay nodes in ${namespace}`} headers={HEADERS}>
        {nodes.map((node) => (
          <NodeRow
            key={node.id}
            node={node}
            now={data?.fetchedAt ?? 0}
            streamsOpen={streamsOf === node.id}
            onToggleStreams={() => setStreamsOf((open) => (open === node.id ? null : node.id))}
            onShowSubscriptions={() => onShowSubscriptions(node.id)}
          />
        ))}
      </RelayTable>
      <Pagination
        page={page}
        pageSize={RELAY_PAGE_SIZE}
        hasNext={data?.list.page.hasMore}
        onPageChange={setPage}
        label="nodes"
      />
      {streamsOf && (
        <RelayNodeStreams
          key={streamsOf}
          namespace={namespace}
          nodeId={streamsOf}
          repository={repository}
          onClose={() => setStreamsOf(null)}
        />
      )}
    </RelayListState>
  );
}

function NodeRow({
  node,
  now,
  streamsOpen,
  onToggleStreams,
  onShowSubscriptions,
}: {
  node: RelayNode;
  now: number;
  streamsOpen: boolean;
  onToggleStreams: () => void;
  onShowSubscriptions: () => void;
}) {
  const lease = leaseState(node, now);
  const facts = nodeProcessFacts(node);
  return (
    <tr className={rowClass}>
      <td className={cellClass}>
        <div
          className={cn(
            'max-w-[14rem] truncate font-semibold',
            node.info.name ? 'text-fg' : 'text-faint'
          )}
          title={node.info.name ?? undefined}
        >
          {node.info.name ?? 'Unnamed node'}
        </div>
        <div className="whitespace-nowrap font-mono text-[0.714rem] text-faint" title={node.id}>
          {formatShortId(node.id)}
        </div>
      </td>
      <td className={cn(cellClass, 'whitespace-nowrap text-muted')}>
        {facts.length ? facts.join(' · ') : <span className="text-faint">Not reported</span>}
      </td>
      <td className={cn(cellClass, 'whitespace-nowrap text-muted tnum')}>
        {formatDateTime(node.registeredAt)}
      </td>
      <td className={cn(cellClass, 'whitespace-nowrap')} title={formatDateTime(node.leaseUntil)}>
        <StatusDot
          label={lease === 'healthy' ? 'Healthy' : 'Expired'}
          tone={lease === 'healthy' ? 'green' : 'red'}
        />
        <div className="text-[0.714rem] text-faint tnum">
          {lease === 'healthy' ? 'until' : 'ended'} {formatUntil(node.leaseUntil, now)}
        </div>
      </td>
      <td
        className={cn(cellClass, 'whitespace-nowrap text-muted tnum')}
        title={node.lastHeartbeat === null ? undefined : formatDateTime(node.lastHeartbeat)}
      >
        {node.lastHeartbeat === null ? (
          <span className="text-faint">{lease === 'healthy' ? 'None yet' : 'Lease ended'}</span>
        ) : (
          formatRelativeTime(node.lastHeartbeat, now)
        )}
      </td>
      <td className={numericCellClass}>{formatNumber(node.backlog)}</td>
      <td
        className={cn(numericCellClass, node.dropped > 0 && 'font-bold text-danger')}
        title={node.dropped > 0 ? 'Messages dropped because the inbox was full' : undefined}
      >
        {formatNumber(node.dropped)}
      </td>
      <td className={numericCellClass}>
        <button
          type="button"
          onClick={onShowSubscriptions}
          aria-label={`Show subscriptions of ${node.info.name ?? node.id}`}
          className="rounded-sm font-semibold text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {formatNumber(node.subscriptions)}
        </button>
      </td>
      <td className={cellClass}>
        <Button size="sm" variant="ghost" aria-expanded={streamsOpen} onClick={onToggleStreams}>
          {streamsOpen ? 'Hide' : 'Show'}
        </Button>
      </td>
    </tr>
  );
}

/** Live subscriber streams attached to one node through Bunqueue's TCP server. */
function RelayNodeStreams({
  namespace,
  nodeId,
  repository,
  onClose,
}: {
  namespace: string;
  nodeId: string;
  repository: RelayRepository;
  onClose: () => void;
}) {
  const { data, error, loading, refetch } = usePolledData(
    (signal) => repository.connections(namespace, nodeId, signal),
    [namespace, nodeId, repository]
  );
  return (
    <Card className="mt-3">
      <CardHeader
        title={`Streams of node ${formatShortId(nodeId)}`}
        headingLevel={3}
        action={
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
        }
      />
      <RelayListState
        loaded={data !== null}
        loading={loading}
        error={error}
        empty={(data ?? []).length === 0}
        emptyTitle="No open subscriber streams"
        emptyHint="Streams are TCP connections that receive this node's messages. An embedded or polling client has none."
        onRetry={refetch}
      >
        <RelayTable
          label={`Streams of node ${nodeId}`}
          headers={[
            'Address',
            { label: 'Open for', numeric: true },
            { label: 'Idle', numeric: true },
          ]}
        >
          {(data ?? []).map((stream) => (
            <tr key={`${stream.address}:${stream.age}`} className={rowClass}>
              <td className={cn(cellClass, 'font-mono text-muted')}>{stream.address}</td>
              <td className={numericCellClass}>{formatSeconds(stream.age)}</td>
              <td className={numericCellClass}>{formatSeconds(stream.idle)}</td>
            </tr>
          ))}
        </RelayTable>
      </RelayListState>
    </Card>
  );
}
