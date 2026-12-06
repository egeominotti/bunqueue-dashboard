import { agentRequest } from '@/lib/bq/transport';
import type { AuditLogSnapshot } from '../domain/auditView';

/** Newest-first window of the operator audit trail kept by the control agent. */
export function fetchAuditLog(signal?: AbortSignal): Promise<AuditLogSnapshot> {
  return agentRequest<AuditLogSnapshot>('/audit?limit=1000', signal ? { signal } : undefined);
}
