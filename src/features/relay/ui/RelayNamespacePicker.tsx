import { Pagination } from '@/components/ui/Pagination';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import type { RelayOverview } from '../application/RelayRepository';
import { RELAY_PAGE_SIZE } from '../domain/relayView';
import { cellClass, numericCellClass, RelayTable, rowClass } from './RelayTable';

const COUNT_HEADERS = [
  { label: 'Nodes', numeric: true },
  { label: 'Subscriptions', numeric: true },
  { label: 'Patterns', numeric: true },
  { label: 'Retained', numeric: true },
] as const;

/** Namespace selector: one row per active namespace with its four live counts. */
export function RelayNamespacePicker({
  overview,
  active,
  page,
  onSelect,
  onPageChange,
}: {
  overview: RelayOverview;
  active: string | null;
  page: number;
  onSelect: (namespace: string) => void;
  onPageChange: (page: number) => void;
}) {
  return (
    <section aria-labelledby="relay-namespaces-title">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2
          id="relay-namespaces-title"
          className="text-xs font-bold uppercase tracking-wider text-fg"
        >
          Namespaces
        </h2>
        <span className="text-[0.786rem] text-faint tnum">
          {formatNumber(overview.total)} active
        </span>
      </div>
      <RelayTable label="Relay namespaces" headers={['Namespace', ...COUNT_HEADERS]}>
        {overview.namespaces.map(({ namespace, counts }) => {
          const selected = namespace === active;
          return (
            <tr
              key={namespace}
              className={cn(rowClass, selected && 'bg-surface-active')}
              aria-current={selected ? 'true' : undefined}
            >
              <td className={cellClass}>
                <button
                  type="button"
                  onClick={() => onSelect(namespace)}
                  aria-pressed={selected}
                  className={cn(
                    'max-w-[28rem] truncate rounded-sm text-left font-mono font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                    selected ? 'text-cyan' : 'text-fg hover:text-cyan'
                  )}
                  title={namespace}
                >
                  {namespace}
                </button>
              </td>
              <td className={numericCellClass}>{formatNumber(counts.nodes)}</td>
              <td className={numericCellClass}>{formatNumber(counts.subscriptions)}</td>
              <td className={numericCellClass}>{formatNumber(counts.patterns)}</td>
              <td className={numericCellClass}>{formatNumber(counts.retained)}</td>
            </tr>
          );
        })}
      </RelayTable>
      <Pagination
        page={page}
        pageSize={RELAY_PAGE_SIZE}
        total={overview.total}
        onPageChange={onPageChange}
        label="namespaces"
      />
    </section>
  );
}
