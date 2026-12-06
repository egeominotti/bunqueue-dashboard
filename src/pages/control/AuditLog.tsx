import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { Select } from '@/components/ui/form';
import { IconDownload, IconLogs } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchInput } from '@/components/ui/SearchInput';
import {
  AUDIT_CSV_COLUMNS,
  type AuditOutcomeFilter,
  auditCsvRows,
  countAuditOutcomes,
  filterAuditRows,
  toAuditRows,
} from '@/features/audit/domain/auditView';
import { fetchAuditLog } from '@/features/audit/infrastructure/auditApi';
import { AuditLogTable } from '@/features/audit/ui/AuditLogTable';
import { downloadCsv } from '@/lib/exportFile';
import { formatNumber } from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';

const OUTCOMES: ReadonlyArray<[AuditOutcomeFilter, string]> = [
  ['all', 'All results'],
  ['ok', 'Succeeded'],
  ['failed', 'Failed'],
  ['blocked', 'Blocked (read-only)'],
];

function Fact({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[0.714rem] uppercase tracking-wider text-faint">{label}</span>
      <span className={tone ?? 'text-fg'}>{value}</span>
    </div>
  );
}

export function AuditLog() {
  const { data, error, loading, refetch } = usePolledData(fetchAuditLog);
  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState<AuditOutcomeFilter>('all');
  const rows = useMemo(() => toAuditRows(data?.entries ?? []), [data]);
  const visible = useMemo(() => filterAuditRows(rows, query, outcome), [rows, query, outcome]);
  const counts = useMemo(() => countAuditOutcomes(rows), [rows]);

  const exportCsv = () =>
    downloadCsv(
      `bunqueue-audit-${new Date().toISOString().slice(0, 19).replaceAll(':', '')}`,
      auditCsvRows(visible),
      AUDIT_CSV_COLUMNS
    );

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every change made through this dashboard: what, on which target, from where, and the result."
        live={!!data && !error}
        actions={
          <Button size="sm" onClick={exportCsv} disabled={visible.length === 0}>
            <IconDownload className="size-3.5" /> Export CSV
          </Button>
        }
      />

      {error && data && (
        <OfflineBanner
          message="Audit refresh failed: showing the last loaded entries."
          onRetry={refetch}
        />
      )}

      {!data && loading && <LoadingState label="Loading audit log…" />}
      {!data && error && <ErrorState error={error} onRetry={refetch} />}

      {data && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs">
            <Fact
              label="Mode"
              value={data.readOnly ? 'Read-only' : 'Read-write'}
              tone={data.readOnly ? 'font-semibold text-warning' : 'text-success'}
            />
            <Fact
              label="Retention"
              value={
                data.persistent
                  ? `last ${formatNumber(data.capacity)} here, full history in the audit file`
                  : `last ${formatNumber(data.capacity)}, memory only`
              }
            />
            <Fact label="Changes" value={formatNumber(counts.total)} />
            <Fact
              label="Failed"
              value={formatNumber(counts.failed)}
              tone={counts.failed ? 'text-danger' : 'text-muted'}
            />
            <Fact
              label="Blocked"
              value={formatNumber(counts.blocked)}
              tone={counts.blocked ? 'text-warning' : 'text-muted'}
            />
          </div>
          {!data.persistent && (
            <p className="text-[0.786rem] text-faint">
              Entries live in memory and reset when the dashboard restarts. Set{' '}
              <code className="text-cyan">DASHBOARD_AUDIT_LOG</code> to keep a durable JSON Lines
              record.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Filter by action, target, client or status…"
              aria-label="Filter audit entries"
              wrapperClassName="w-full sm:w-80"
            />
            <Select
              aria-label="Result"
              value={outcome}
              onChange={(event) => setOutcome(event.target.value as AuditOutcomeFilter)}
              className="w-48"
            >
              {OUTCOMES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <span className="ml-auto text-[0.786rem] text-faint tnum">
              {formatNumber(visible.length)} of {formatNumber(rows.length)}
            </span>
          </div>

          {rows.length === 0 ? (
            <EmptyState
              icon={<IconLogs />}
              title="No changes recorded yet"
              hint="Pausing a queue, retrying a job, editing a cron or restarting the server shows up here with its result."
            />
          ) : visible.length === 0 ? (
            <EmptyState title="No entries match these filters" />
          ) : (
            <AuditLogTable rows={visible} />
          )}
        </div>
      )}
    </>
  );
}
