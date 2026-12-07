import { agentRequest } from '@/lib/bq/transport';
import type { AuditEntry } from '../../../../shared/governancePolicy';
import { AUDIT_PAGE_SIZE, type AuditLogQuery, type AuditLogSnapshot } from '../domain/auditView';

const EXPORT_PAGE_SIZE = 1000;
/** The agent keeps at most 100,000 entries in memory. */
const MAX_EXPORT_PAGES = 100;

function auditPath(query: AuditLogQuery, limit: number, offset: number): string {
  const params = new URLSearchParams({ limit: String(limit) });
  if (offset > 0) params.set('offset', String(offset));
  if (query.outcome !== 'all') params.set('outcome', query.outcome);
  if (query.query.trim()) params.set('q', query.query.trim());
  return `/audit?${params.toString()}`;
}

/** One page of the operator audit trail kept by the control agent, newest first. */
export function fetchAuditLog(
  query: AuditLogQuery,
  signal?: AbortSignal
): Promise<AuditLogSnapshot> {
  return agentRequest<AuditLogSnapshot>(
    auditPath(query, AUDIT_PAGE_SIZE, query.page * AUDIT_PAGE_SIZE),
    signal ? { signal } : undefined
  );
}

/** Every retained entry that matches the filters, for the CSV export. */
export async function fetchAllAuditEntries(
  query: Omit<AuditLogQuery, 'page'>,
  signal?: AbortSignal
): Promise<AuditEntry[]> {
  const entries: AuditEntry[] = [];
  for (let page = 0; page < MAX_EXPORT_PAGES; page++) {
    const snapshot = await agentRequest<AuditLogSnapshot>(
      auditPath({ ...query, page }, EXPORT_PAGE_SIZE, page * EXPORT_PAGE_SIZE),
      signal ? { signal } : undefined
    );
    entries.push(...snapshot.entries);
    // An agent without paging answers every request with the same newest entries.
    if (snapshot.total === undefined || entries.length >= snapshot.total) break;
    if (snapshot.entries.length === 0) break;
  }
  return entries;
}
