import fixtures from './fixtures.json';

export type Json = Record<string, unknown>;
export const F = fixtures as unknown as Record<string, Json>;

export function demoQueuePriorityCounts(queue: string): Json {
  const fixture = F[`counts_${queue}`]?.counts as Record<string, number> | undefined;
  const counts: Record<string, number> = {};
  if (fixture?.waiting) counts['0'] = fixture.waiting;
  if (fixture?.prioritized) counts['5'] = fixture.prioritized;
  return { ok: true, queue, counts };
}

export function demoCronDetail(name: string): Json {
  const list = Array.isArray(F.crons.crons) ? (F.crons.crons as Json[]) : [];
  const found = list.find((cron) => cron.name === name);
  return found ? { ok: true, cron: found } : { ok: false, error: 'Cron job not found' };
}

export function demoCluster(): Json {
  const now = Date.now();
  return {
    mode: 'postgres',
    namespace: 'production',
    brokerId: 'bq-k8s-pod-01',
    staleThresholdMs: 30_000,
    nodes: [
      {
        brokerId: 'bq-k8s-pod-01',
        startedAt: now - 15_120_000,
        heartbeatAt: now - 1_200,
        uptimeMs: 15_120_000,
        heartbeatAgeMs: 1_200,
        status: 'online',
        activeLeases: 14,
        workers: 2,
        isSelf: true,
      },
      {
        brokerId: 'bq-k8s-pod-02',
        startedAt: now - 14_880_000,
        heartbeatAt: now - 1_800,
        uptimeMs: 14_880_000,
        heartbeatAgeMs: 1_800,
        status: 'online',
        activeLeases: 11,
        workers: 2,
        isSelf: false,
      },
      {
        brokerId: 'bq-k8s-pod-03',
        startedAt: now - 9_420_000,
        heartbeatAt: now - 2_100,
        uptimeMs: 9_420_000,
        heartbeatAgeMs: 2_100,
        status: 'online',
        activeLeases: 9,
        workers: 1,
        isSelf: false,
      },
    ],
  };
}

export function demoMetrics(): Json {
  const stats = F.stats.stats as Record<string, number>;
  return {
    ok: true,
    metrics: {
      totalPushed: stats.totalPushed,
      totalPulled: stats.totalPulled,
      totalCompleted: stats.totalCompleted,
      totalFailed: stats.totalFailed,
    },
  };
}

export function demoHeapStats(): Json {
  return {
    ok: true,
    memory: { heapUsed: 94, heapTotal: 150, rss: 181 },
    heap: { objectCount: 486_204, protectedCount: 1284, globalCount: 312 },
    collections: {},
    topObjectTypes: [
      { type: 'Structure', count: 42_118 },
      { type: 'Object', count: 31_064 },
      { type: 'Function', count: 18_902 },
      { type: 'string', count: 12_447 },
      { type: 'Array', count: 8021 },
    ],
  };
}

export function demoMutationResponse(
  clean: string,
  segments: string[],
  requestBody?: unknown
): Json {
  if (clean === '/gc') {
    return {
      ok: true,
      before: { heapUsed: 118, heapTotal: 176, rss: 214 },
      after: { heapUsed: 94, heapTotal: 150, rss: 181 },
    };
  }
  if (clean.endsWith('/db/query')) {
    return {
      ok: true,
      columns: ['note'],
      rows: [['This is the demo. Queries run against a static in-memory sample.']],
      rowCount: 1,
      truncated: false,
      ms: 0.4,
    };
  }
  if (clean.endsWith('/jobs/pull-batch')) {
    return { ok: true, jobs: [], tokens: [] };
  }
  if (clean === '/jobs/heartbeat-batch') {
    const ids = (requestBody as { ids?: unknown } | undefined)?.ids;
    return { ok: true, data: { ok: true, count: Array.isArray(ids) ? ids.length : 0 } };
  }
  if (clean === '/crons') {
    const body = (requestBody && typeof requestBody === 'object' ? requestBody : {}) as Record<
      string,
      unknown
    >;
    return {
      ok: true,
      cron: {
        name: typeof body.name === 'string' ? body.name : 'demo-cron',
        jobName: typeof body.jobName === 'string' && body.jobName ? body.jobName : 'default',
        queue: typeof body.queue === 'string' ? body.queue : 'emails',
        schedule: typeof body.schedule === 'string' ? body.schedule : null,
        repeatEvery: typeof body.repeatEvery === 'number' ? body.repeatEvery : null,
        nextRun: Date.now() + 60_000,
        executions: 0,
        priority: typeof body.priority === 'number' ? body.priority : 0,
        timezone: typeof body.timezone === 'string' ? body.timezone : null,
        maxLimit: typeof body.maxLimit === 'number' ? body.maxLimit : null,
      },
    };
  }
  if (segments[0] === 'jobs' && segments[1] && segments[2] === 'wait') {
    return { ok: true, completed: true, result: { sent: true, provider: 'demo' } };
  }
  if (
    clean.endsWith('/clean') ||
    clean.endsWith('/promote-jobs') ||
    clean.endsWith('/drain') ||
    clean.endsWith('/dlq/purge')
  ) {
    return { ok: true, count: 0 };
  }
  if (clean.endsWith('/jobs/bulk')) {
    const jobs = (requestBody as { jobs?: unknown } | undefined)?.jobs;
    const ids = Array.isArray(jobs) ? jobs.map((_, index) => `demo-${index + 1}`) : ['demo-1'];
    return { ok: true, ids };
  }
  if (clean.endsWith('/jobs')) {
    return { ok: true, id: `demo-${segments.join('-')}`, ids: ['demo-1'] };
  }
  return { ok: true };
}
