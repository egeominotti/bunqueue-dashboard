import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { CronFull, JobFull } from '../src/lib/bqTypes';
import { demoApiResponse } from '../src/lib/demo/api';
import { CronTable, cronEnded, cronWindow } from '../src/pages/control/cron/CronTable';
import { JobInspector } from '../src/pages/control/JobInspector';
import { checkpointNote } from '../src/pages/control/jobInspector/JobInspectorContent';
import { JobSummary } from '../src/pages/control/jobInspector/JobMetadataGrid';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

function render(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(createElement(MemoryRouter, null, element)));
  return host;
}

beforeEach(() => {
  useConnectionStore.setState({ baseUrl: 'http://bq2100.test', token: '', agentToken: '' });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '' });
});

describe('Bunqueue 2.10 job fields in Job Inspector', () => {
  test('shows broker claims and a pending deferred failure', () => {
    const job: JobFull = {
      id: 'job-210',
      queue: 'billing',
      name: 'charge',
      state: 'waiting',
      attempts: 1,
      maxAttempts: 3,
      attemptsStarted: 2,
      deferredFailure: 'card expired',
    };
    const host = render(createElement(JobSummary, { job }));
    expect(host.textContent).toContain('Attempts started2');
    expect(host.textContent).toContain('Deferred failure');
    expect(host.textContent).toContain('card expired');

    const plain = render(createElement(JobSummary, { job: { id: 'job-old', state: 'waiting' } }));
    expect(plain.textContent).not.toContain('Attempts started');
    expect(plain.textContent).not.toContain('Deferred failure');
  });

  test('labels the embedded returnvalue of an active job as a checkpoint', async () => {
    let processed = 41;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/logs')) return Response.json({ ok: true, data: { logs: [], count: 0 } });
      if (url.endsWith('/jobs/job-live')) {
        return Response.json({
          ok: true,
          job: {
            id: 'job-live',
            queue: 'ingest',
            name: 'stream',
            state: 'active',
            attemptsStarted: 1,
            returnvalue: { processed },
          },
        });
      }
      return Response.json({ ok: false, error: 'unexpected' });
    }) as typeof fetch;
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    cleanups.push(() => {
      act(() => root.unmount());
      host.remove();
    });
    act(() =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/job?id=job-live'] },
          createElement(JobInspector)
        )
      )
    );
    await settle(30);
    expect(host.textContent).toContain('Checkpoint result');
    expect(host.textContent).toContain('"processed": 41');
    expect(host.textContent).toContain('Latest durable checkpoint');

    processed = 97;
    const refresh = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === 'Refresh checkpoint'
    );
    expect(refresh).toBeDefined();
    act(() => refresh?.click());
    await settle(30);
    expect(host.textContent).toContain('"processed": 97');
  });
});

describe('Bunqueue 2.10 checkpoint copy follows the job state', () => {
  test('only an active job is described as still running', () => {
    expect(checkpointNote('active')).toContain('running processor');
    expect(checkpointNote('failed')).toBe(
      'Last durable checkpoint saved before the job failed. The job produced no final result.'
    );
    expect(checkpointNote('waiting')).toContain('earlier attempt');
    expect(checkpointNote(undefined)).toContain('earlier attempt');
  });
});

describe('Bunqueue 2.10 cron windows in Cron Manager', () => {
  const base: CronFull = {
    name: 'campaign',
    queue: 'emails',
    schedule: '0 9 * * 1',
    repeatEvery: null,
    nextRun: 0,
    executions: 12,
    maxLimit: null,
    timezone: null,
  };

  test('derives the window label and the ended state from endDate', () => {
    expect(cronWindow(base)).toBeNull();
    expect(cronWindow({ ...base, startDate: 1_000 })).toMatch(/^from /);
    expect(cronWindow({ ...base, startDate: 1_000, endDate: 2_000 })).toMatch(/^from .+ until /);
    expect(cronEnded({ ...base, endDate: 2_000 }, 3_000)).toBe(true);
    expect(cronEnded({ ...base, endDate: 4_000 }, 3_000)).toBe(false);
    expect(cronEnded({ ...base, nextRun: 5_000, endDate: 2_000 }, 3_000)).toBe(false);
    expect(cronEnded(base, 3_000)).toBe(false);
  });

  test('renders window, scheduler key and Ended next run', () => {
    const host = render(
      createElement(CronTable, {
        crons: [{ ...base, startDate: 1_000, endDate: 2_000, schedulerKey: 'campaign:spring' }],
        page: 0,
        removing: new Set<string>(),
        onPageChange: () => undefined,
        onRemove: () => undefined,
      })
    );
    expect(host.textContent).toContain('key campaign:spring');
    expect(host.textContent).toContain('until');
    expect(host.textContent).toContain('Ended');
  });

  test('the demo exposes an ended scheduler with a window and key', () => {
    const body = demoApiResponse('/crons', 'GET', '') as unknown as { crons: CronFull[] };
    const campaign = body.crons.find((cron) => cron.name === 'spring-campaign');
    expect(campaign?.schedulerKey).toBe('campaign:spring');
    expect(campaign && cronEnded(campaign)).toBe(true);
  });
});
