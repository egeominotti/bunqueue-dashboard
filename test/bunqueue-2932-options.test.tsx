import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { encodedAddJobRequest, encodedBulkJobRequest } from '../src/lib/bq';
import type { JobFull } from '../src/lib/bqTypes';
import { buildCloneState } from '../src/lib/cloneJob';
import { buildAddJobSubmission, initialAddJobValues } from '../src/pages/control/addJob/formModel';
import {
  cloneKeepJobsDefaults,
  parseBackoffJitter,
  resolveKeepJobsField,
} from '../src/pages/control/addJob/retentionOptions';
import { validateBulkItems } from '../src/pages/control/bulkAdd/validation';
import { buildCronBody, type CronFormValues } from '../src/pages/control/cron/model';
import { JobBackoff } from '../src/pages/control/job/JobBackoff';
import { JobSummary } from '../src/pages/control/jobInspector/JobMetadataGrid';
import { jobFromEnvelope } from '../src/pages/control/jobInspector/jobValidation';
import { ensureDom } from './domSetup';

ensureDom();

const cleanups: Array<() => void> = [];

function render(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(element));
  return { host, unmount };
}

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
});

describe('Bunqueue 2.9.32 weight, dedup.keepLastIfActive, KeepJobs, and backoff.jitter', () => {
  test('encodes and validates weight, keepLastIfActive, structured KeepJobs, and backoff.jitter', () => {
    const single = JSON.parse(
      encodedAddJobRequest({
        name: 'embed',
        data: { tokens: 4096 },
        weight: 4096,
        backoff: { type: 'exponential', delay: 500, maxDelay: 10_000, jitter: 0.25 },
        removeOnComplete: { age: 3600, count: 500, limit: 1000 },
        removeOnFail: 100,
      })
    ) as Record<string, unknown>;
    expect(single.weight).toBe(4096);
    expect(single.backoff).toEqual({
      type: 'exponential',
      delay: 500,
      maxDelay: 10_000,
      jitter: 0.25,
    });
    expect(single.removeOnComplete).toEqual({ age: 3600, count: 500, limit: 1000 });
    expect(single.removeOnFail).toBe(100);

    expect(() => encodedAddJobRequest({ data: {}, weight: 0 })).toThrow('weight');
    expect(() =>
      encodedAddJobRequest({
        data: {},
        backoff: { type: 'fixed', delay: 100, jitter: 1.5 },
      })
    ).toThrow('jitter');
    expect(() =>
      encodedAddJobRequest({
        data: {},
        removeOnComplete: -2 as unknown as boolean,
      })
    ).toThrow('removeOnComplete');

    const bulk = JSON.parse(
      encodedBulkJobRequest([
        {
          name: 'sync',
          data: { org: 'acme' },
          weight: 8,
          uniqueKey: 'org:acme',
          dedup: { ttl: 30_000, keepLastIfActive: true },
          removeOnComplete: { count: 25 },
        },
      ])
    ) as { jobs: Array<Record<string, unknown>> };
    expect(bulk.jobs[0]?.weight).toBe(8);
    expect(bulk.jobs[0]?.dedup).toEqual({ ttl: 30_000, keepLastIfActive: true });

    expect(parseBackoffJitter('1.2').ok).toBe(false);
    expect(resolveKeepJobsField(true, '10', '', 'Complete').ok).toBe(false);
    expect(cloneKeepJobsDefaults(0)).toEqual({ remove: true, count: '', age: '', limit: '' });
  });

  test('AddJob, BulkAddJobs, Cron, Clone, JobSummary, and JobBackoff support all 2.9.32 options', () => {
    const form = {
      ...initialAddJobValues(undefined, 'inference'),
      weight: '128',
      backoff: '1000',
      backoffType: 'exponential' as const,
      backoffJitter: '0',
      uniqueKey: 'prompt:42',
      dedupKeepLastIfActive: true,
      keepCompleteCount: '50',
      keepCompleteAge: '3600',
    };
    const sub = buildAddJobSubmission(form);
    expect(sub.ok).toBe(true);
    if (!sub.ok) return;
    expect(sub.body.weight).toBe(128);
    expect(sub.body.backoff).toEqual({ type: 'exponential', delay: 1000, jitter: 0 });
    expect(sub.body.dedup).toEqual({ keepLastIfActive: true });
    expect(sub.body.removeOnComplete).toEqual({ count: 50, age: 3600 });

    const bulkValidated = validateBulkItems(
      [
        {
          name: 'batch-llm',
          data: { prompt: 'hi' },
          weight: 64,
          uniqueKey: 'u1',
          dedup: { keepLastIfActive: true },
          backoff: { type: 'custom-decorrelated', delay: 200, jitter: 0.4 },
          removeOnComplete: { count: 10, age: 600 },
          removeOnFail: 20,
        },
      ],
      {},
      'spec'
    );
    expect(bulkValidated.ok).toBe(true);

    const cronValues: CronFormValues = {
      name: 'hourly-rollup',
      jobName: 'rollup',
      queue: 'analytics',
      mode: 'every',
      schedule: '',
      every: '60000',
      dataText: '{}',
      timezone: '',
      priority: '',
      preventOverlap: true,
      skipIfNoWorker: false,
      maxLimit: '',
      immediately: false,
      skipMissedOnRestart: false,
      uniqueKey: 'rollup-key',
      dedupTtl: '',
      dedupExtend: false,
      dedupReplace: false,
      dedupKeepLastIfActive: true,
      jobMaxAttempts: '3',
      jobBackoff: '500',
      jobBackoffType: 'fixed',
      jobBackoffMaxDelay: '',
      jobBackoffJitter: '0.1',
      jobTimeout: '',
      jobDelay: '',
      jobStallTimeout: '',
      jobRemoveOnComplete: true,
      jobRemoveOnFail: false,
    };
    const cron = buildCronBody(cronValues);
    expect(cron.ok).toBe(true);
    if (cron.ok) {
      expect(cron.body.dedup).toEqual({ keepLastIfActive: true });
      expect(cron.body.jobOptions?.backoff).toEqual({ type: 'fixed', delay: 500, jitter: 0.1 });
    }

    const richJob: JobFull = {
      id: 'job-rich-1',
      queue: 'inference',
      name: 'generate',
      state: 'active',
      processedBy: 'worker-gpu-1',
      weight: 256,
      attempts: 0,
      maxAttempts: 3,
      backoffConfig: { type: 'exponential', delay: 1000, maxDelay: 30_000, jitter: 0.25 },
      deduplicationTtl: 60_000,
      deduplicationKeepLastIfActive: true,
      removeOnComplete: { count: -1, age: 3600, limit: 250 },
      removeOnFail: 10,
      data: { prompt: 'hello' },
    };
    expect(jobFromEnvelope({ ok: true, job: richJob }, { canonical: true })).toEqual(richJob);
    expect(
      jobFromEnvelope(
        {
          ok: true,
          job: {
            ...richJob,
            backoffConfig: { type: 'custom-decorrelated', delay: 200, jitter: 0 },
          },
        },
        { canonical: true }
      )?.backoffConfig?.type
    ).toBe('custom-decorrelated');
    const cloned = buildCloneState(richJob);
    expect(cloned.clone.options.weight).toBe(256);
    expect(cloned.clone.options.dedup).toEqual({ ttl: 60_000, keepLastIfActive: true });
    expect(cloned.clone.options.backoffConfig?.jitter).toBe(0.25);
    expect(cloned.clone.options.removeOnComplete).toEqual({ count: -1, age: 3600, limit: 250 });

    const clonedForm = initialAddJobValues(cloned.clone);
    expect(clonedForm.weight).toBe('256');
    expect(clonedForm.backoffJitter).toBe('0.25');
    expect(clonedForm.dedupKeepLastIfActive).toBe(true);
    expect(clonedForm.keepCompleteCount).toBe('-1');
    expect(clonedForm.keepCompleteAge).toBe('3600');
    expect(clonedForm.keepCompleteLimit).toBe('250');
    expect(clonedForm.keepFailCount).toBe('10');
    const clonedSub = buildAddJobSubmission({ ...clonedForm, uniqueKey: 'k1' });
    expect(clonedSub.ok).toBe(true);
    if (clonedSub.ok) {
      expect(clonedSub.body.removeOnComplete).toEqual({ count: -1, age: 3600, limit: 250 });
    }

    const { host: summaryHost } = render(
      createElement(MemoryRouter, null, createElement(JobSummary, { job: richJob }))
    );
    expect(summaryHost.textContent).toContain('Weight');
    expect(summaryHost.textContent).toContain('256');
    expect(summaryHost.textContent).toContain('keep last if active');
    expect(summaryHost.textContent).toContain('keep all');

    const { host: backoffHost } = render(createElement(JobBackoff, { job: richJob }));
    expect(backoffHost.textContent).toContain('subtracts up to 25% jitter (75%');
  });
});
