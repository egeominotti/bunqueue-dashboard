import { demoAuditResponse } from './audit';
import { demoBackupResponse } from './backups';
import {
  DEMO_CONFIG,
  demoControlLogs,
  demoQueueWorkers,
  demoReloadTls,
  demoStatus,
  demoWorkers,
} from './control';
import { DB_INFO, DB_TABLES, dbSchema } from './databaseFixtures';
import { dbRows } from './databaseView';
import { demoFlowResponse } from './flows';
import { DEMO_JOB_POOL, demoJobResponse, retagDemoJob } from './jobs';
import {
  demoCluster,
  demoCronDetail,
  demoHeapStats,
  demoMetrics,
  demoMutationResponse,
  demoQueuePriorityCounts,
  F,
  type Json,
} from './shared';
import { demoWorkflowResponse } from './workflows';

export const API_ROOTS = new Set([
  'audit',
  'events',
  'health',
  'healthz',
  'live',
  'ready',
  'ping',
  'stats',
  'metrics',
  'storage',
  'dashboard',
  'queues',
  'queue-operations',
  'relay',
  'jobs',
  'crons',
  'webhooks',
  'workers',
  'dlq',
  'control',
  'db',
  'workflows',
  'flows',
  'backup',
  'gc',
  'heapstats',
]);

function nonNegativeInt(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function demoQueueResponse(segments: string[], search: string): Json | null {
  if (segments[0] !== 'queues' || !segments[1]) return null;
  const queue = safeDecode(segments[1]);
  if (segments[2] === 'workers') return demoQueueWorkers(queue);
  if (segments[2] === 'priority-counts') return demoQueuePriorityCounts(queue);
  if (segments[2] === 'counts') {
    if (F[`counts_${queue}`]) return F[`counts_${queue}`];
    if (queue.startsWith('bq-dashboard-benchmark-')) {
      return {
        ok: true,
        counts: {
          waiting: 0,
          prioritized: 0,
          delayed: 0,
          active: 0,
          paused: 0,
          'waiting-children': 0,
          completed: 0,
          failed: 0,
        },
      };
    }
    return { ok: true, counts: {} };
  }
  if (segments[2] === 'dlq' && segments[3] === 'stats') {
    return {
      ok: true,
      stats:
        queue === 'emails'
          ? { total: 2, byReason: { timeout: 1, max_attempts: 1 } }
          : { total: 0, byReason: {} },
    };
  }
  if (segments[2] === 'dlq') {
    const fixture = F[`dlq_${queue}`];
    if (!fixture) return { ok: true, entries: [], total: 0 };
    const entries = (Array.isArray(fixture.entries) ? fixture.entries : []).map((entry) => {
      if (!entry || typeof entry !== 'object') return entry;
      const record = entry as Record<string, unknown>;
      const job = record.job && typeof record.job === 'object' ? (record.job as Json) : null;
      return job && !Object.hasOwn(job, 'processedBy')
        ? { ...record, job: { ...job, processedBy: `worker-${queue}-1` } }
        : record;
    });
    const params = new URLSearchParams(search);
    const limit = nonNegativeInt(params.get('limit'), 50);
    const offset = nonNegativeInt(params.get('offset'), 0);
    return { ...fixture, entries: entries.slice(offset, offset + limit), total: entries.length };
  }
  if (segments[2] === 'stall-config') {
    return {
      ok: true,
      config: { enabled: true, stallInterval: 30000, maxStalls: 3, gracePeriod: 5000 },
    };
  }
  if (segments[2] === 'dlq-config') {
    return {
      ok: true,
      config: {
        autoRetry: false,
        autoRetryInterval: 60000,
        maxAutoRetries: 3,
        maxAge: null,
        maxEntries: 1000,
      },
    };
  }
  if (segments[2] !== 'jobs' || segments[3] !== 'list') return null;
  const params = new URLSearchParams(search);
  const ascValues = params.getAll('asc');
  if (
    ascValues.length > 1 ||
    (ascValues.length === 1 && ascValues[0] !== 'true' && ascValues[0] !== 'false')
  ) {
    return { ok: false, error: 'asc must be "true" or "false"' };
  }
  const limit = nonNegativeInt(params.get('limit'), 50);
  const offset = nonNegativeInt(params.get('offset'), 0);
  const wanted = (params.get('states') ?? params.get('state') ?? '')
    .split(',')
    .map((state) => state.trim())
    .filter(Boolean);
  const matches = (state: unknown) =>
    wanted.length === 0 ||
    wanted.includes(String(state)) ||
    (wanted.includes('waiting') && state === 'prioritized');
  const jobs = DEMO_JOB_POOL.flatMap((job, poolIndex) =>
    matches(job.state) ? [retagDemoJob(job, queue, poolIndex)] : []
  );
  if (ascValues.length === 1) {
    const dir = ascValues[0] === 'false' ? -1 : 1;
    jobs.sort((left, right) => {
      const lc = typeof left.createdAt === 'number' ? left.createdAt : 0;
      const rc = typeof right.createdAt === 'number' ? right.createdAt : 0;
      if (lc !== rc) return (lc - rc) * dir;
      return String(left.id ?? '').localeCompare(String(right.id ?? '')) * dir;
    });
  }
  return {
    ok: true,
    jobs: jobs.slice(offset, offset + limit),
  };
}

function demoDashboardQueues(search: string): Json {
  const fixture = F.dashboardQueues;
  const queues = Array.isArray(fixture.queues) ? fixture.queues : [];
  const params = new URLSearchParams(search);
  const requestedLimit = Number(params.get('limit') ?? fixture.limit);
  const requestedOffset = Number(params.get('offset') ?? fixture.offset);
  const limit =
    Number.isSafeInteger(requestedLimit) && requestedLimit >= 0
      ? requestedLimit
      : Number(fixture.limit);
  const offset =
    Number.isSafeInteger(requestedOffset) && requestedOffset >= 0
      ? requestedOffset
      : Number(fixture.offset);

  return {
    ...fixture,
    queues: queues.slice(offset, offset + limit),
    total: queues.length,
    limit,
    offset,
  };
}

function demoDatabaseResponse(segments: string[], search: string): Json | null {
  if (segments[0] !== 'db') return null;
  if (segments[1] === 'info') return DB_INFO;
  if (segments[1] === 'tables' && !segments[2]) return DB_TABLES;
  if (segments[1] !== 'tables' || !segments[2]) return null;
  const table = safeDecode(segments[2]);
  if (segments[3] === 'schema') return dbSchema(table);
  if (segments[3] === 'cell') return { ok: true, value: 'demo cell value' };
  return dbRows(table, search);
}

export function demoApiResponse(
  path: string,
  method: string,
  search: string,
  requestBody?: unknown
): Json {
  const clean = path.replace(/\/+$/, '') || '/';
  const segments = clean.split('/').filter(Boolean);

  if (segments[0] === 'control') {
    if (segments[1] === 'reload-tls' && method === 'POST') return demoReloadTls();
    if (segments[1] === 'logs') return demoControlLogs();
    if (segments[1] === 'config') return { ...DEMO_CONFIG, configRevision: 1 };
    return demoStatus();
  }
  if (clean === '/audit' && method === 'GET') return demoAuditResponse(search);
  if (segments[0] === 'workflows') return demoWorkflowResponse(segments, search, method);
  if (segments[0] === 'backup') return demoBackupResponse(segments, method);
  if (segments[0] === 'flows') return demoFlowResponse(segments, method, search, requestBody);
  if (method !== 'GET') return demoMutationResponse(clean, segments, requestBody);

  if (clean === '/workers') return demoWorkers();
  if (clean === '/healthz' || clean === '/live') return { ok: true, status: 'OK' };
  if (clean === '/ready') return { ok: true, ready: true };
  if (clean === '/metrics') return demoMetrics();
  if (clean === '/heapstats') return demoHeapStats();

  if (clean === '/dashboard/queues') return demoDashboardQueues(search);

  if (clean === '/dashboard') {
    const workerPayload = demoWorkers().data as {
      workers: unknown[];
      stats: { total: number; active: number };
    };
    return {
      ...F.dashboard,
      workers: {
        total: workerPayload.stats.total,
        active: workerPayload.stats.active,
        list: workerPayload.workers,
        truncated: false,
      },
      cluster: demoCluster(),
    };
  }

  const exact: Record<string, string> = {
    '/health': 'health',
    '/ping': 'ping',
    '/stats': 'stats',
    '/storage': 'storage',
    '/queues/summary': 'queuesSummary',
    '/crons': 'crons',
    '/webhooks': 'webhooks',
    '/dlq/stats': 'dlqStats',
  };
  if (exact[clean]) return F[exact[clean]];
  if (segments[0] === 'crons' && segments[1] && !segments[2]) {
    return demoCronDetail(safeDecode(segments[1]));
  }
  if (segments[0] === 'dashboard' && segments[1] === 'queues' && segments[2]) {
    const queue = safeDecode(segments[2]);
    return F[`detail_${queue}`] ?? F.detail_emails;
  }
  return (
    demoQueueResponse(segments, search) ??
    demoJobResponse(segments, search) ??
    demoDatabaseResponse(segments, search) ?? { ok: true }
  );
}
