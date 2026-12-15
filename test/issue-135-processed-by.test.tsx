import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { DlqEntryFull, JobFull } from '../src/lib/bqTypes';
import { demoApiResponse } from '../src/lib/demo/api';
import { DlqProTable } from '../src/pages/control/dlq/DlqProTable';
import { DlqRow } from '../src/pages/control/dlq/DlqRow';
import { JobSummary } from '../src/pages/control/jobInspector/JobMetadataGrid';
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

describe('Issue #135 — display job.processedBy in JobInspector and DLQ', () => {
  test('JobSummary renders Processed by with worker name and copy button when set, and placeholder when unset', () => {
    const processed: JobFull = {
      id: 'job-gpu-1',
      queue: 'inference',
      name: 'llama-generate',
      state: 'completed',
      processedBy: 'gpu-worker-a100-02',
      createdAt: 1_700_000_000_000,
      startedAt: 1_700_000_000_100,
      completedAt: 1_700_000_000_900,
    };
    const { host: withWorker } = render(
      createElement(MemoryRouter, null, createElement(JobSummary, { job: processed }))
    );
    expect(withWorker.textContent).toContain('Processed by');
    expect(withWorker.textContent).toContain('gpu-worker-a100-02');

    const waiting: JobFull = {
      id: 'job-wait-1',
      queue: 'inference',
      name: 'llama-generate',
      state: 'waiting',
      createdAt: 1_700_000_000_000,
    };
    const { host: withoutWorker } = render(
      createElement(MemoryRouter, null, createElement(JobSummary, { job: waiting }))
    );
    expect(withoutWorker.textContent).toContain('Processed by');
    const terms = [...withoutWorker.querySelectorAll('dt')];
    const processedTerm = terms.find((dt) => dt.textContent?.trim() === 'Processed by');
    expect(processedTerm?.parentElement?.querySelector('dd')?.textContent).toBe('—');
  });

  test('DlqRow expanded view surfaces job.processedBy when present', () => {
    const entry: DlqEntryFull = {
      job: {
        id: 'dlq-job-1',
        name: 'transcode',
        queue: 'media',
        processedBy: 'gpu-worker-h100-04',
        attempts: 3,
      },
      enteredAt: 1_700_000_000_000,
      reason: 'max_attempts',
      error: 'CUDA OOM',
      attempts: [],
    };
    const { host } = render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          'table',
          null,
          createElement(
            'tbody',
            null,
            createElement(DlqRow, { entry, isOpen: true, onToggle: () => {}, attempts: [] })
          )
        )
      )
    );
    expect(host.textContent).toContain('processed by gpu-worker-h100-04');

    const key = `${entry.job.id}-${entry.enteredAt}`;
    const { host: proHost } = render(
      createElement(
        MemoryRouter,
        null,
        createElement(DlqProTable, {
          entries: [entry],
          expanded: new Set([key]),
          onToggle: () => {},
        })
      )
    );
    expect(proHost.textContent).toContain('processed by gpu-worker-h100-04');
  });

  test('demo job and DLQ reads expose processedBy on active and terminal jobs', () => {
    const listed = demoApiResponse('/queues/emails/jobs/list', 'GET', '?states=completed') as {
      jobs: Array<{ id: string; processedBy?: string }>;
    };
    expect(listed.jobs.length).toBeGreaterThan(0);
    expect(typeof listed.jobs[0]?.processedBy).toBe('string');
    expect((listed.jobs[0]?.processedBy ?? '').length).toBeGreaterThan(0);

    const dlq = demoApiResponse('/queues/emails/dlq', 'GET', '') as {
      entries: Array<{ job?: { processedBy?: string } }>;
    };
    expect(dlq.entries.length).toBeGreaterThan(0);
    expect(dlq.entries[0]?.job?.processedBy).toBe('worker-emails-1');
  });
});
