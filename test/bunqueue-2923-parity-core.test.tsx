import { describe, expect, test } from 'bun:test';
import { encodedAddJobRequest, encodedBulkJobRequest } from '../src/lib/bq/jobPayload';
import type { JobFull } from '../src/lib/bqTypes';
import { buildCloneState } from '../src/lib/cloneJob';
import { demoApiResponse } from '../src/lib/demo/api';
import { demoWorkers } from '../src/lib/demo/control';

describe('Bunqueue 2.9.23 jobPayload validation', () => {
  test('accepts full 2.9.23 pattern and interval RepeatOptions with window, tz, offset, immediately, jobId', () => {
    const patternBody = encodedAddJobRequest({
      name: 'digest',
      data: { region: 'eu' },
      repeat: {
        pattern: '0 9 * * *',
        limit: 12,
        tz: 'Europe/Rome',
        startDate: 1_780_000_000_000,
        endDate: 1_790_000_000_000,
        immediately: true,
        offset: 5_000,
        jobId: 'digest-eu',
      },
    });
    expect(JSON.parse(patternBody).repeat).toEqual({
      pattern: '0 9 * * *',
      limit: 12,
      tz: 'Europe/Rome',
      startDate: 1_780_000_000_000,
      endDate: 1_790_000_000_000,
      immediately: true,
      offset: 5_000,
      jobId: 'digest-eu',
    });

    const isoWindow = encodedBulkJobRequest([
      {
        data: { ping: true },
        repeat: {
          every: 30_000,
          startDate: '2026-06-01T00:00:00Z',
          endDate: '2026-07-01T00:00:00Z',
          immediately: false,
        },
      },
    ]);
    expect(JSON.parse(isoWindow).jobs[0].repeat).toEqual({
      every: 30_000,
      startDate: Date.parse('2026-06-01T00:00:00Z'),
      endDate: Date.parse('2026-07-01T00:00:00Z'),
      immediately: false,
    });
  });

  test('rejects invalid repeat configurations and repeat cross-field conflicts', () => {
    const invalidCases: Array<Record<string, unknown>> = [
      { data: {}, repeat: {} },
      { data: {}, repeat: { every: 60_000, pattern: '0 9 * * *' } },
      { data: {}, repeat: { pattern: '' } },
      { data: {}, repeat: { pattern: '   ' } },
      { data: {}, repeat: { pattern: 'x'.repeat(257) } },
      { data: {}, repeat: { every: 0 } },
      { data: {}, repeat: { every: 1000, limit: 0 } },
      { data: {}, repeat: { every: 1000, tz: '' } },
      { data: {}, repeat: { every: 1000, tz: 'a'.repeat(129) } },
      { data: {}, repeat: { every: 1000, startDate: 2000, endDate: 1000 } },
      { data: {}, repeat: { every: 1000, startDate: 'not-a-date' } },
      { data: {}, repeat: { every: 1000, immediately: 'yes' } },
      { data: {}, repeat: { every: 1000, offset: -1 } },
      { data: {}, repeat: { every: 1000, jobId: '' } },
      { data: {}, repeat: { every: 1000, bogus: 1 } },
      { data: {}, jobId: 'top-id', repeat: { every: 1000 } },
      { data: {}, dependsOn: ['parent-1'], repeat: { pattern: '*/5 * * * *' } },
    ];
    for (const payload of invalidCases) {
      expect(() =>
        encodedAddJobRequest(payload as unknown as Parameters<typeof encodedAddJobRequest>[0])
      ).toThrow();
    }
    expect(() =>
      encodedBulkJobRequest([{ data: {}, jobId: 'bulk-id', repeat: { pattern: '@hourly' } }])
    ).toThrow();
    expect(() =>
      encodedBulkJobRequest([{ data: {}, dependsOn: ['p1'], repeat: { every: 5000 } }])
    ).toThrow();
  });

  test('validates backoff.maxDelay bounds and rejects unknown keys or getter traps on backoff', () => {
    const valid = encodedAddJobRequest({
      data: { ok: true },
      backoff: { type: 'exponential', delay: 1000, maxDelay: 86_400_000 },
    });
    expect(JSON.parse(valid).backoff).toEqual({
      type: 'exponential',
      delay: 1000,
      maxDelay: 86_400_000,
    });

    const bulkValid = encodedBulkJobRequest([
      { data: { ok: true }, backoff: { type: 'fixed', delay: 500, maxDelay: 0 } },
    ]);
    expect(JSON.parse(bulkValid).jobs[0].backoff).toEqual({
      type: 'fixed',
      delay: 500,
      maxDelay: 0,
    });

    const customValid = encodedAddJobRequest({
      data: { ok: true },
      backoff: { type: 'linear', delay: 1000 },
    });
    expect(JSON.parse(customValid).backoff).toEqual({ type: 'linear', delay: 1000 });

    const invalidBackoffs: unknown[] = [
      { type: 'exponential', delay: 1000, maxDelay: -1 },
      { type: 'exponential', delay: 1000, maxDelay: 86_400_001 },
      { type: 'exponential', delay: 1000, maxDelay: '5000' },
      { type: 'exponential', delay: 1000, extra: true },
      { type: '   ', delay: 1000 },
      { type: 'fixed', delay: -10 },
      -5,
    ];
    for (const backoff of invalidBackoffs) {
      expect(() =>
        encodedAddJobRequest({
          data: {},
          backoff: backoff as Parameters<typeof encodedAddJobRequest>[0]['backoff'],
        })
      ).toThrow();
      expect(() =>
        encodedBulkJobRequest([
          {
            data: {},
            backoff: backoff as Parameters<typeof encodedAddJobRequest>[0]['backoff'],
          },
        ])
      ).toThrow();
    }

    let reads = 0;
    const trappedBackoff = Object.defineProperty({ type: 'exponential', delay: 1000 }, 'maxDelay', {
      enumerable: true,
      get: () => (++reads === 1 ? 5000 : 99_999_999),
    });
    const serialized = encodedBulkJobRequest([
      {
        data: {},
        backoff: trappedBackoff as Parameters<typeof encodedAddJobRequest>[0]['backoff'],
      },
    ]);
    expect(reads).toBe(1);
    expect(JSON.parse(serialized).jobs[0].backoff).toEqual({
      type: 'exponential',
      delay: 1000,
      maxDelay: 5000,
    });
  });
});

describe('Bunqueue 2.9.23 cloneJob parity', () => {
  test('preserves backoffConfig.maxDelay, stallTimeout, stackTraceLimit, and dedup options', () => {
    const source: JobFull = {
      id: 'job-99',
      queue: 'billing',
      name: 'charge-card',
      data: { invoiceId: 'inv-1' },
      backoffConfig: { type: 'exponential', delay: 2000, maxDelay: 120_000 },
      stallTimeout: 45_000,
      stackTraceLimit: 20,
      deduplicationTtl: 60_000,
      deduplicationExtend: true,
      deduplicationReplace: false,
    };
    const { clone } = buildCloneState(source);
    expect(clone.options.backoffConfig).toEqual({
      type: 'exponential',
      delay: 2000,
      maxDelay: 120_000,
    });
    expect(clone.options.stallTimeout).toBe(45_000);
    expect(clone.options.stackTraceLimit).toBe(20);
    expect(clone.options.dedup).toEqual({ ttl: 60_000, extend: true });
  });

  test('omits dedup when source job only has broker default false/null dedup fields', () => {
    const source: JobFull = {
      id: 'job-100',
      queue: 'emails',
      deduplicationTtl: null,
      deduplicationExtend: false,
      deduplicationReplace: false,
      stallTimeout: null,
    };
    const { clone } = buildCloneState(source);
    expect(clone.options.dedup).toBeUndefined();
    expect(clone.options.stallTimeout).toBeUndefined();
  });
});

describe('Bunqueue 2.9.23 Demo API parity', () => {
  test('exposes concurrencySlots in /workers stats and supports POST /control/reload-tls', () => {
    const workers = demoWorkers() as { data: { stats: Record<string, number> } };
    expect(workers.data.stats.concurrencySlots).toBe(14);
    expect(demoApiResponse('/control/reload-tls', 'POST', '')).toEqual({
      ok: true,
      reloaded: true,
      signal: 'SIGHUP',
    });
  });

  test('enriches POST /crons response with jobName, priority, timezone, and maxLimit', () => {
    const created = demoApiResponse('/crons', 'POST', '', {
      name: 'hourly-sync',
      jobName: 'sync-worker',
      queue: 'reports',
      schedule: '0 * * * *',
      priority: 5,
      timezone: 'Europe/Rome',
      maxLimit: 100,
    }) as { ok: boolean; cron: Record<string, unknown> };
    expect(created.ok).toBe(true);
    expect(created.cron).toMatchObject({
      name: 'hourly-sync',
      jobName: 'sync-worker',
      queue: 'reports',
      schedule: '0 * * * *',
      priority: 5,
      timezone: 'Europe/Rome',
      maxLimit: 100,
    });
  });

  test('serves 2.9.23 queue workers, priority-counts, cron detail, job wait, and health/metrics routes', () => {
    const emailWorkers = demoApiResponse('/queues/emails/workers', 'GET', '') as {
      ok: boolean;
      workers: Array<{ id: string; queues: string[] }>;
    };
    expect(emailWorkers.ok).toBe(true);
    expect(emailWorkers.workers.map((w) => w.id)).toEqual(['wrk-9f21c3d0']);
    const staleQueueWorkers = demoApiResponse('/queues/reports/workers', 'GET', '') as {
      ok: boolean;
      workers: unknown[];
    };
    expect(staleQueueWorkers).toEqual({ ok: true, workers: [] });

    expect(demoApiResponse('/queues/emails/priority-counts', 'GET', '')).toEqual({
      ok: true,
      queue: 'emails',
      counts: { '0': 2, '5': 7 },
    });
    expect(demoApiResponse('/queues/unknown/priority-counts', 'GET', '')).toEqual({
      ok: true,
      queue: 'unknown',
      counts: {},
    });

    expect(demoApiResponse('/crons/nightly-report', 'GET', '')).toMatchObject({
      ok: true,
      cron: { name: 'nightly-report', queue: 'reports', jobName: 'generate-report' },
    });
    expect(demoApiResponse('/crons/does-not-exist', 'GET', '')).toEqual({
      ok: false,
      error: 'Cron job not found',
    });

    expect(demoApiResponse('/jobs/job-42/wait', 'POST', '', { timeout: 5000 })).toMatchObject({
      ok: true,
      completed: true,
      result: expect.any(Object),
    });

    expect(demoApiResponse('/healthz', 'GET', '')).toEqual({ ok: true, status: 'OK' });
    expect(demoApiResponse('/live', 'GET', '')).toEqual({ ok: true, status: 'OK' });
    expect(demoApiResponse('/ready', 'GET', '')).toEqual({ ok: true, ready: true });
    expect(demoApiResponse('/metrics', 'GET', '')).toMatchObject({
      ok: true,
      metrics: { totalPushed: expect.any(Number) },
    });
  });
});
