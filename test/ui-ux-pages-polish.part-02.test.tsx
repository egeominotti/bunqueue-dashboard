import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { JobFull, WorkerFull } from '../src/lib/bqTypes';
import { JobActionsPanel } from '../src/pages/control/job/JobActionsPanel';
import { JobInspectorContent } from '../src/pages/control/jobInspector/JobInspectorContent';
import { WorkersPro } from '../src/pages/control/WorkersPro';
import { settle } from './domSetup';
import {
  json,
  mount,
  setInput,
  setupPolishTestEnv,
  teardownPolishTestEnv,
} from './ui-ux-pages-polish.helpers';

beforeEach(setupPolishTestEnv);
afterEach(teardownPolishTestEnv);

describe('Wave 3 U2 — JobInspector 2.9.23 metadata, progress message, waitForJob & WorkersPro', () => {
  test('JobInspectorContent renders No job loaded CTAs, queue link, error copy button, and 2.9.23 metadata', () => {
    const empty = mount(
      createElement(
        MemoryRouter,
        null,
        createElement(JobInspectorContent, {
          job: null,
          result: { fetched: false, value: undefined },
          resultError: null,
          loading: false,
          notFound: false,
          busy: false,
          lookup: async () => {},
          act: async () => {},
        })
      )
    );
    expect(empty.host.textContent).toContain('No job loaded');
    expect(empty.host.querySelector('a[href="/jobs"]')).not.toBeNull();
    expect(empty.host.querySelector('a[href="/search"]')).not.toBeNull();

    const richJob: JobFull = {
      id: 'job-2923',
      queue: 'invoices',
      name: 'generate-pdf',
      state: 'failed',
      failedReason: 'upstream timeout',
      stacktrace: ['Error: upstream timeout', '  at worker.ts:10'],
      parentId: 'parent-42',
      groupId: 'tenant-acme',
      tags: ['urgent', 'eu-west'],
      cronName: 'nightly-billing',
      uniqueKey: 'inv-2026-001',
      lifo: true,
      durable: true,
      stallTimeout: 45_000,
      ttl: 120_000,
      timeout: 30_000,
      repeat: { every: 60_000, limit: 10, count: 3 },
      deduplicationTtl: 15_000,
      deduplicationExtend: true,
      deduplicationReplace: false,
      manuallyParked: true,
      progress: 55,
      progressMessage: 'rendering page 3 of 5',
    };
    const full = mount(
      createElement(
        MemoryRouter,
        null,
        createElement(JobInspectorContent, {
          job: richJob,
          result: { fetched: false, value: undefined },
          resultError: null,
          loading: false,
          notFound: false,
          busy: false,
          lookup: async () => {},
          act: async () => {},
        })
      )
    );
    expect(full.host.querySelector('a[href="/queues/invoices"]')?.textContent).toBe('invoices');
    expect(full.host.querySelector('a[href="/job?id=parent-42"]')?.textContent).toBe('parent-42');
    for (const expected of [
      'tenant-acme',
      'urgent',
      'eu-west',
      'nightly-billing',
      'inv-2026-001',
      'LIFO',
      'Durable',
      'Manually parked',
      'rendering page 3 of 5',
    ]) {
      expect(full.host.textContent).toContain(expected);
    }
    expect(
      full.host.querySelectorAll('button[aria-label="Copy to clipboard"]').length
    ).toBeGreaterThanOrEqual(3);
  });

  test('JobActionsPanel sends progressMessage to setJobProgress and supports bounded waitForJob with abort', async () => {
    const requests: Array<{ url: string; body?: string }> = [];
    let waitSignal: AbortSignal | undefined;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, body: typeof init?.body === 'string' ? init.body : undefined });
      if (url.endsWith('/wait')) {
        waitSignal = init?.signal ?? undefined;
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError'))
          );
        });
      }
      return Promise.resolve(json({ ok: true }));
    }) as typeof fetch;

    const { host } = mount(
      createElement(JobActionsPanel, {
        job: { id: 'act-1', queue: 'q', state: 'active' },
        busy: false,
        act: (_label, fn) => {
          void fn();
        },
      })
    );
    setInput(host.querySelector<HTMLInputElement>('input[name="job-progress"]')!, '42');
    setInput(
      host.querySelector<HTMLInputElement>('input[name="job-progress-message"]')!,
      'step two'
    );
    const progBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Progress'
    )!;
    act(() => progBtn.click());
    await settle(10);
    const progReq = requests.find((r) => r.url.endsWith('/jobs/act-1/progress'));
    expect(progReq).toBeDefined();
    expect(JSON.parse(progReq!.body!)).toEqual({ progress: 42, message: 'step two' });

    const waitBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Wait for completion')
    )!;
    act(() => waitBtn.click());
    await settle(10);
    expect(waitSignal?.aborted).toBe(false);
    const cancelBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Cancel wait')
    )!;
    act(() => cancelBtn.click());
    await settle(10);
    expect(waitSignal?.aborted).toBe(true);
  });

  test('WorkersPro displays concurrencySlots, host/pid, concurrency, currentJob link, uptime, CopyButton, queue links & Clear search CTA', async () => {
    const worker: WorkerFull = {
      id: 'wk-prod-1',
      name: 'billing-worker',
      queues: ['invoices', 'emails'],
      concurrency: 8,
      hostname: 'node-04.internal',
      pid: 4321,
      status: 'active',
      registeredAt: 1_700_000_000_000,
      lastSeen: 1_700_003_600_000,
      activeJobs: 2,
      processedJobs: 500,
      failedJobs: 3,
      currentJob: 'job-cur-7',
      uptime: 3_660_000,
    };
    globalThis.fetch = (() =>
      Promise.resolve(
        json({ ok: true, data: { workers: [worker], stats: { concurrencySlots: 16 } } })
      )) as typeof fetch;

    const { host } = mount(createElement(MemoryRouter, null, createElement(WorkersPro)));
    await settle(20);
    expect(host.textContent).toContain('Concurrency Slots');
    expect(host.textContent).toContain('16');
    expect(host.textContent).toContain('node-04.internal');
    expect(host.textContent).toContain('4321');
    expect(host.textContent).toContain('1h 1m');
    expect(host.querySelector('a[href="/job?id=job-cur-7"]')).not.toBeNull();
    expect(host.querySelector('a[href="/queues/invoices"]')).not.toBeNull();
    expect(host.querySelector('button[aria-label="Copy to clipboard"]')).not.toBeNull();
    expect(host.innerHTML).toContain('text-danger');

    const search = host.querySelector<HTMLInputElement>('input[name="workers-search"]')!;
    setInput(search, 'does-not-exist');
    const clearCta = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Clear search'
    );
    expect(clearCta).toBeDefined();
    act(() => clearCta!.click());
    expect(search.value).toBe('');
  });
});
