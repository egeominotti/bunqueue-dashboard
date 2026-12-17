import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { Pagination } from '@/components/ui/Pagination';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatNumber } from '@/lib/format';
import { activateResultProfile } from './inspect';
import type { DiscoveryRow, ScanReport } from './model';
import { SCAN_LIMITS } from './scanner';

const RESULTS_PAGE_SIZE = 25;

const MAX_DATE_MS = 8.64e15;

export function formatObservedTimestamp(ts: unknown): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || Math.abs(ts) > MAX_DATE_MS) {
    return 'Unknown';
  }
  const date = new Date(ts);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
}

export function discoveryRowKey(row: DiscoveryRow): string {
  return `${row.source.id.length}:${row.source.id}:${row.queue.length}:${row.queue}:${row.job.id}`;
}

export function inspectRowKey(row: DiscoveryRow): string {
  return `${row.source.id.length}:${row.source.id}:${row.source.baseUrl.length}:${row.source.baseUrl}:${row.queue.length}:${row.queue}:${row.job.id}`;
}

export function useInspectJobAction() {
  const navigate = useNavigate();
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);
  const onInspect = useCallback(
    (row: DiscoveryRow, key: string) => {
      try {
        activateResultProfile(row.source);
        setErrorState(null);
        navigate(`/job?id=${encodeURIComponent(row.job.id)}`);
      } catch (cause) {
        setErrorState({
          key,
          message: cause instanceof Error ? cause.message : 'Source profile changed.',
        });
      }
    },
    [navigate]
  );
  return { errorState, onInspect };
}

export function InspectJob({
  row,
  rowKey,
  error,
  onInspect,
}: {
  row: DiscoveryRow;
  rowKey: string;
  error: string;
  onInspect: (row: DiscoveryRow, key: string) => void;
}) {
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Inspect job ${row.job.id}`}
        onClick={() => onInspect(row, rowKey)}
      >
        {row.job.id}
      </Button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </>
  );
}
export function ScanCoverage({ report }: { report: ScanReport }) {
  return (
    <Card>
      <div role="status" className="text-sm text-muted">
        {report.partial ? 'Partial scan' : 'Scan complete'} · {report.inspectedJobs} jobs inspected
        · {report.scannedQueues} queues · {report.requests} requests · {report.elapsedMs} ms. These
        offset-based live reads can change during scanning. Listing{' '}
        {formatNumber(report.rows.length)} of {formatNumber(report.matches)} observed matches (a
        scan keeps at most {formatNumber(SCAN_LIMITS.results)}).
      </div>
      {report.limitsHit.length > 0 && (
        <p className="mt-2 text-sm text-warning">Limits reached: {report.limitsHit.join(', ')}.</p>
      )}
      <ul className="mt-2 space-y-1 text-xs text-muted">
        {report.coverage.map((item) => (
          <li key={item.profileId}>
            {item.profileName}: {item.status} · {item.queues}
            {item.discoveredQueues !== undefined ? ` of ${item.discoveredQueues}` : ''} queues ·{' '}
            {item.inspectedJobs} jobs. {item.errors.join(' ')}
          </li>
        ))}
      </ul>
    </Card>
  );
}
export function DiscoveryResults({ report }: { report: ScanReport }) {
  const { errorState, onInspect } = useInspectJobAction();
  // A new scan starts on its first page.
  const [paging, setPaging] = useState({ report, page: 0 });
  const page = paging.report === report ? paging.page : 0;
  const start = page * RESULTS_PAGE_SIZE;
  return (
    <>
      <ScanCoverage report={report} />
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Observed job matches</caption>
          <thead className="bg-surface-2 text-muted">
            <tr>
              {['Job ID', 'Profile', 'Queue', 'State', 'Name', 'Priority', 'Created'].map(
                (title) => (
                  <th key={title} scope="col" className="p-3">
                    {title}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody>
            {report.rows.slice(start, start + RESULTS_PAGE_SIZE).map((row) => {
              const key = discoveryRowKey(row);
              const inspectKey = inspectRowKey(row);
              return (
                <tr className="border-t border-line" key={key}>
                  {/* A job ID is read and copied whole: keep it on one line; the table scrolls. */}
                  <td className="whitespace-nowrap p-3">
                    <div className="inline-flex items-center gap-1">
                      <InspectJob
                        row={row}
                        rowKey={inspectKey}
                        error={errorState?.key === inspectKey ? errorState.message : ''}
                        onInspect={onInspect}
                      />
                      <CopyButton value={row.job.id} />
                    </div>
                  </td>
                  <td className="p-3">
                    <Clipped value={row.source.name} />
                  </td>
                  <td className="p-3">
                    <Clipped value={row.queue} />
                  </td>
                  <td className="p-3">
                    <StatusBadge status={row.state} />
                  </td>
                  <td className="p-3">
                    <Clipped value={row.job.name ?? '—'} />
                  </td>
                  <td className="p-3">{row.job.priority ?? '—'}</td>
                  <td className="p-3">{formatObservedTimestamp(row.job.createdAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {report.rows.length === 0 && (
          <p className="p-5 text-sm text-muted">No matches observed in scanned coverage.</p>
        )}
      </div>
      <Pagination
        page={page}
        pageSize={RESULTS_PAGE_SIZE}
        total={report.rows.length}
        onPageChange={(next) => setPaging({ report, page: next })}
        label="matches"
      />
    </>
  );
}

/** One line per name: long queue or job names end in an ellipsis, full text on hover. */
function Clipped({ value }: { value: string }) {
  return (
    <span title={value} className="block max-w-[14rem] truncate">
      {value}
    </span>
  );
}
