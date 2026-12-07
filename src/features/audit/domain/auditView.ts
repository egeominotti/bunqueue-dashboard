import {
  type AuditCounts,
  type AuditOutcomeFilter,
  auditRequestLine,
} from '../../../../shared/auditFilter';
import { type AuditEntry, describeAuditAction } from '../../../../shared/governancePolicy';

export {
  type AuditCounts,
  type AuditOutcomeFilter,
  countAuditOutcomes,
} from '../../../../shared/auditFilter';

export const AUDIT_PAGE_SIZE = 50;

export interface AuditLogSnapshot {
  ok: true;
  readOnly: boolean;
  persistent: boolean;
  capacity: number;
  latestSeq: number;
  entries: AuditEntry[];
  /** Entries matching the filters across every page. Absent on agents that predate paging. */
  total?: number;
  /** Outcomes of every retained entry. Absent on agents that predate paging. */
  counts?: AuditCounts;
}

export interface AuditLogQuery {
  page: number;
  query: string;
  outcome: AuditOutcomeFilter;
}

export interface AuditRow extends AuditEntry {
  action: string;
  target?: string;
  /** Raw request line, for auditors who need the exact endpoint. */
  request: string;
}

export function toAuditRows(entries: readonly AuditEntry[]): AuditRow[] {
  return entries.map((entry) => {
    const { action, target } = describeAuditAction(entry.surface, entry.method, entry.path);
    return {
      ...entry,
      action,
      ...(target === undefined ? {} : { target }),
      request: auditRequestLine(entry),
    };
  });
}

export const AUDIT_CSV_COLUMNS = [
  'time',
  'action',
  'target',
  'outcome',
  'status',
  'durationMs',
  'client',
  'broker',
  'request',
] as const;

/** ISO-8601 UTC timestamps: exports are for other tools, not for reading in a locale. */
export function auditCsvRows(rows: readonly AuditRow[]): Array<Record<string, unknown>> {
  return rows.map((row) => ({
    time: new Date(row.at).toISOString(),
    action: row.action,
    target: row.target ?? '',
    outcome: row.outcome,
    status: row.status,
    durationMs: row.durationMs,
    client: row.client,
    broker: row.broker ?? '',
    request: row.request,
  }));
}
