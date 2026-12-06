import {
  type AuditEntry,
  type AuditOutcome,
  describeAuditAction,
} from '../../../../shared/governancePolicy';

export interface AuditLogSnapshot {
  ok: true;
  readOnly: boolean;
  persistent: boolean;
  capacity: number;
  latestSeq: number;
  entries: AuditEntry[];
}

export interface AuditRow extends AuditEntry {
  action: string;
  target?: string;
  /** Raw request line, for auditors who need the exact endpoint. */
  request: string;
}

export type AuditOutcomeFilter = AuditOutcome | 'all';

export function toAuditRows(entries: readonly AuditEntry[]): AuditRow[] {
  return entries.map((entry) => {
    const { action, target } = describeAuditAction(entry.surface, entry.method, entry.path);
    return {
      ...entry,
      action,
      ...(target === undefined ? {} : { target }),
      request: entry.broker
        ? `${entry.method} /brokers/${entry.broker}${entry.path}`
        : `${entry.method} /${entry.surface}${entry.path}`,
    };
  });
}

export function filterAuditRows(
  rows: readonly AuditRow[],
  query: string,
  outcome: AuditOutcomeFilter
): AuditRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (outcome === 'all' || row.outcome === outcome) &&
      (!needle ||
        [row.action, row.target ?? '', row.client, row.request, String(row.status)].some((value) =>
          value.toLowerCase().includes(needle)
        ))
  );
}

export interface AuditCounts {
  total: number;
  ok: number;
  failed: number;
  blocked: number;
}

export function countAuditOutcomes(rows: readonly AuditRow[]): AuditCounts {
  const counts: AuditCounts = { total: rows.length, ok: 0, failed: 0, blocked: 0 };
  for (const row of rows) counts[row.outcome] += 1;
  return counts;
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
