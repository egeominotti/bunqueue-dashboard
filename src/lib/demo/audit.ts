import {
  countAuditOutcomes,
  isAuditOutcomeFilter,
  matchesAuditFilter,
} from '../../../shared/auditFilter';
import type { AuditEntry } from '../../../shared/governancePolicy';
import type { Json } from './shared';

type Sample = Pick<AuditEntry, 'surface' | 'method' | 'path'> & Partial<AuditEntry>;

/**
 * One operator shift, repeated: routine changes and two failed calls. Nothing is blocked,
 * because the demo is not read-only and only read-only mode blocks a change.
 */
const SHIFT: readonly Sample[] = [
  { surface: 'api', method: 'POST', path: '/queues/emails/pause' },
  { surface: 'api', method: 'PUT', path: '/queues/emails/rate-limit' },
  { surface: 'api', method: 'POST', path: '/queues/emails/resume' },
  { surface: 'api', method: 'POST', path: '/queues/notifications/jobs' },
  {
    surface: 'api',
    method: 'POST',
    path: '/jobs/019f252b-8716-7000-bbec-d8c65e09f340/move-to-wait',
  },
  {
    surface: 'api',
    method: 'DELETE',
    path: '/jobs/019f252b-86c0-7000-a54e-3816c968ebf0',
    status: 404,
    outcome: 'failed',
  },
  { surface: 'api', method: 'POST', path: '/crons' },
  { surface: 'agent', method: 'POST', path: '/backup/now', durationMs: 1840 },
  { surface: 'api', method: 'PUT', path: '/queues/image-processing/concurrency' },
  { surface: 'agent', method: 'POST', path: '/workflows/wf-refund-2026-0803/signal' },
  {
    surface: 'api',
    method: 'POST',
    path: '/webhooks',
    status: 502,
    outcome: 'failed',
    durationMs: 310,
  },
  { surface: 'agent', method: 'PUT', path: '/control/config', client: 'loopback' },
];
const SHIFTS = 6;
const CLIENTS = ['10.0.4.21', '10.0.4.37', '10.0.6.12'];
const BASE_TIME = Date.UTC(2026, 6, 3, 9, 0, 0);

/** Oldest first, so `seq` grows with time as it does on the agent. */
const ENTRIES: AuditEntry[] = Array.from({ length: SHIFT.length * SHIFTS }, (_, index) => {
  const sample = SHIFT[index % SHIFT.length] as Sample;
  return {
    seq: index + 1,
    at: BASE_TIME + index * 7 * 60_000,
    status: 200,
    outcome: 'ok',
    durationMs: 4 + (index % 9) * 3,
    client: CLIENTS[index % CLIENTS.length] as string,
    ...sample,
  };
});

/** `GET /agent/audit`: the same filters and paging as the control agent. */
export function demoAuditResponse(search: string): Json {
  const params = new URLSearchParams(search);
  const outcome = params.get('outcome');
  const limit = Math.min(1000, Math.max(1, Number(params.get('limit')) || 1000));
  const offset = Math.max(0, Number(params.get('offset')) || 0);
  const matching = ENTRIES.toReversed().filter((entry) =>
    matchesAuditFilter(
      entry,
      params.get('q') ?? '',
      isAuditOutcomeFilter(outcome) ? outcome : 'all'
    )
  );
  return {
    ok: true,
    readOnly: false,
    persistent: false,
    capacity: 1000,
    latestSeq: ENTRIES.length,
    total: matching.length,
    counts: countAuditOutcomes(ENTRIES),
    entries: matching.slice(offset, offset + limit),
  };
}
