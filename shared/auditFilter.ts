import { type AuditEntry, type AuditOutcome, describeAuditAction } from './governancePolicy';

export type AuditOutcomeFilter = AuditOutcome | 'all';

export interface AuditCounts {
  total: number;
  ok: number;
  failed: number;
  blocked: number;
}

export function isAuditOutcomeFilter(value: unknown): value is AuditOutcomeFilter {
  return value === 'all' || value === 'ok' || value === 'failed' || value === 'blocked';
}

/** Raw request line, for auditors who need the exact endpoint. */
export function auditRequestLine(entry: AuditEntry): string {
  return entry.broker
    ? `${entry.method} /brokers/${entry.broker}${entry.path}`
    : `${entry.method} /${entry.surface}${entry.path}`;
}

/**
 * One filter for the agent (which pages the trail) and the browser: free text matches
 * the action name, target, client, request line or status, without regard to case.
 */
export function matchesAuditFilter(
  entry: AuditEntry,
  query: string,
  outcome: AuditOutcomeFilter
): boolean {
  if (outcome !== 'all' && entry.outcome !== outcome) return false;
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const { action, target } = describeAuditAction(entry.surface, entry.method, entry.path);
  return [action, target ?? '', entry.client, auditRequestLine(entry), String(entry.status)].some(
    (value) => value.toLowerCase().includes(needle)
  );
}

export function countAuditOutcomes(entries: readonly AuditEntry[]): AuditCounts {
  const counts: AuditCounts = { total: entries.length, ok: 0, failed: 0, blocked: 0 };
  for (const entry of entries) counts[entry.outcome] += 1;
  return counts;
}
