import fixtures from './fixtures.json';

export type Json = Record<string, unknown>;
export const F = fixtures as unknown as Record<string, Json>;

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
  if (clean.endsWith('/clean')) {
    return { ok: true, count: 0 };
  }
  if (clean.endsWith('/jobs') || clean.endsWith('/jobs/bulk')) {
    const jobs = (requestBody as { jobs?: unknown } | undefined)?.jobs;
    const ids =
      Array.isArray(jobs) && jobs.length > 0
        ? jobs.map((_, index) => `demo-${index + 1}`)
        : ['demo-1'];
    return { ok: true, id: `demo-${segments.join('-')}`, ids };
  }
  return { ok: true };
}
