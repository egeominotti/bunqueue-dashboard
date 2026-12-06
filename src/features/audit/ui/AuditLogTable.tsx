import { cn } from '@/lib/cn';
import { formatDateTime, formatMs } from '@/lib/format';
import type { AuditRow } from '../domain/auditView';

const OUTCOME_STYLES: Record<AuditRow['outcome'], string> = {
  ok: 'text-success',
  failed: 'text-danger',
  blocked: 'text-warning',
};

const OUTCOME_LABELS: Record<AuditRow['outcome'], string> = {
  ok: 'OK',
  failed: 'FAILED',
  blocked: 'BLOCKED',
};

export function AuditLogTable({ rows }: { rows: readonly AuditRow[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="whitespace-nowrap border-b border-line text-left text-[0.714rem] uppercase tracking-wider text-faint">
              <th className="px-3 py-2 font-medium">Time</th>
              <th className="px-3 py-2 font-medium">Action</th>
              <th className="px-3 py-2 font-medium">Target</th>
              <th className="px-3 py-2 font-medium">Result</th>
              <th className="px-3 py-2 text-right font-medium">Duration</th>
              <th className="px-3 py-2 font-medium">Client</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.seq} className="border-b border-line/60 align-top last:border-0">
                <td className="whitespace-nowrap px-3 py-2 text-muted tnum">
                  {formatDateTime(row.at)}
                </td>
                <td className="px-3 py-2">
                  <div className="font-semibold text-fg">{row.action}</div>
                  <div
                    className="max-w-[22rem] truncate text-[0.714rem] text-faint"
                    title={row.request}
                  >
                    {row.request}
                  </div>
                </td>
                <td className="max-w-[14rem] truncate px-3 py-2 text-cyan" title={row.target}>
                  {row.target ?? <span className="text-faint">—</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  <span className={cn('font-bold tracking-wide', OUTCOME_STYLES[row.outcome])}>
                    {OUTCOME_LABELS[row.outcome]}
                  </span>{' '}
                  <span className="text-faint tnum">{row.status}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right text-muted tnum">
                  {row.outcome === 'blocked' ? '—' : formatMs(row.durationMs)}
                </td>
                <td className="max-w-[10rem] truncate px-3 py-2 text-muted" title={row.client}>
                  {row.client}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
