import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { AddJob } from '../src/pages/control/AddJob';
import { BulkAddJobs } from '../src/pages/control/BulkAddJobs';
import {
  byName,
  change,
  click,
  installStableFixHooks,
  json,
  render,
  settle,
  waitFor,
} from './control-pages-stable-fixes.helpers';

installStableFixHooks();
const realFetch = globalThis.fetch;

beforeEach(() => {
  useConnectionStore.setState({
    baseUrl: 'http://parity.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

function setTextarea(area: HTMLTextAreaElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set?.call(
      area,
      value
    );
    const propsKey = Object.getOwnPropertyNames(area).find((key) =>
      key.startsWith('__reactProps$')
    );
    const props = propsKey
      ? ((area as unknown as Record<string, unknown>)[propsKey] as {
          onChange?: (event: {
            target: HTMLTextAreaElement;
            currentTarget: HTMLTextAreaElement;
          }) => void;
        })
      : null;
    props?.onChange?.({ target: area, currentTarget: area });
  });
}

function submitForm(host: HTMLElement): void {
  act(() => {
    host
      .querySelector('form')!
      .dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
}

describe('Bunqueue 2.9.23 AddJob parity & UX', () => {
  test('pre-fills queue from ?queue= param, wires add-job-queue label, and renders CopyButton + Inspect link', async () => {
    const requests: Array<{ url: string; method: string; body?: unknown }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      requests.push({ url, method, body });
      if (url.includes('/dashboard/queues?')) {
        return json({ ok: true, queues: [], total: 0, limit: 500, offset: 0 });
      }
      if (url.endsWith('/queues/invoices/jobs') && method === 'POST') {
        return json({ ok: true, id: 'job-single-1' });
      }
      return json({ ok: false, error: url }, 404);
    }) as typeof fetch;

    const view = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/add-job?queue=invoices'] },
        createElement(AddJob)
      )
    );
    await settle(5);

    const queueInput = view.host.querySelector<HTMLInputElement>('#add-job-queue');
    const queueLabel = view.host.querySelector<HTMLLabelElement>('label[for="add-job-queue"]');
    expect(queueInput).not.toBeNull();
    expect(queueLabel?.textContent?.trim()).toBe('Queue');
    expect(queueInput?.value).toBe('invoices');

    change(byName(view.host, 'backoff'), '1000');
    change(byName(view.host, 'backoff-strategy'), 'exponential');
    change(byName(view.host, 'backoff-max-delay'), '60000');
    change(byName(view.host, 'repeat-pattern'), '0 9 * * *');
    change(byName(view.host, 'repeat-tz'), 'Europe/Rome');
    change(byName(view.host, 'repeat-start-date'), '2026-06-01T09:00');
    change(byName(view.host, 'repeat-end-date'), '2026-07-01T09:00');
    click(view.host.querySelector<HTMLElement>('button[aria-label="repeat immediately"]')!);

    submitForm(view.host);
    await waitFor(() => view.host.textContent?.includes('Accepted job ID job-single-1') === true);

    const post = requests.find((r) => r.method === 'POST');
    expect(post?.url).toBe('http://parity.test/queues/invoices/jobs');
    expect(post?.body).toMatchObject({
      backoff: { type: 'exponential', delay: 1000, maxDelay: 60_000 },
      repeat: {
        pattern: '0 9 * * *',
        tz: 'Europe/Rome',
        startDate: new Date('2026-06-01T09:00').getTime(),
        endDate: new Date('2026-07-01T09:00').getTime(),
        immediately: true,
      },
    });
    expect(view.host.querySelector('a[href="/job?id=job-single-1"]')?.textContent).toBe(
      'Inspect →'
    );
    expect(view.host.querySelector('button[aria-label="Copy to clipboard"]')).not.toBeNull();
    view.unmount();
  });

  test('routes single-job submits with stallTimeout, stackTraceLimit, or dedup through bulk and keeps verbatim Accepted job ID UX', async () => {
    const posts: Array<{ url: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/dashboard/queues?')) {
        return json({ ok: true, queues: [], total: 0, limit: 500, offset: 0 });
      }
      if (url.endsWith('/queues/billing/jobs/bulk') && method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
        return json({ ok: true, ids: ['bulk-single-42'] });
      }
      return json({ ok: false, error: url }, 404);
    }) as typeof fetch;

    const view = render(
      createElement(
        MemoryRouter,
        {
          initialEntries: [
            {
              pathname: '/add-job',
              search: '?queue=ignored-when-clone',
              state: {
                clone: {
                  queue: 'billing',
                  name: 'charge',
                  dataText: '{"amount":99}',
                  options: {
                    backoffConfig: { type: 'exponential', delay: 500, maxDelay: 30_000 },
                    stallTimeout: 45_000,
                    stackTraceLimit: 15,
                    dedup: { ttl: 60_000, replace: true },
                  },
                },
              },
            },
          ],
        },
        createElement(AddJob)
      )
    );
    await settle(5);

    expect(byName<HTMLInputElement>(view.host, 'target-queue').value).toBe('billing');
    expect(byName<HTMLInputElement>(view.host, 'backoff-max-delay').value).toBe('30000');
    expect(byName<HTMLInputElement>(view.host, 'stall-timeout').value).toBe('45000');
    expect(byName<HTMLInputElement>(view.host, 'stack-trace-limit').value).toBe('15');
    expect(byName<HTMLInputElement>(view.host, 'dedup-ttl').value).toBe('60000');

    change(byName(view.host, 'unique-key'), 'inv-99');
    submitForm(view.host);
    await waitFor(() => view.host.textContent?.includes('Accepted job ID bulk-single-42') === true);

    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({
      jobs: [
        {
          name: 'charge',
          data: { amount: 99 },
          backoff: { type: 'exponential', delay: 500, maxDelay: 30_000 },
          stallTimeout: 45_000,
          stackTraceLimit: 15,
          uniqueKey: 'inv-99',
          dedup: { ttl: 60_000, replace: true },
        },
      ],
    });
    expect(view.host.querySelector('a[href="/job?id=bulk-single-42"]')?.textContent).toBe(
      'Inspect →'
    );
    expect(view.host.querySelector('button[aria-label="Copy to clipboard"]')).not.toBeNull();
    view.unmount();
  });
});

describe('Bunqueue 2.9.23 BulkAddJobs parity & UX', () => {
  test('wires bulk-add-queue label and accepts backoff.maxDelay + full repeat options', async () => {
    let posted: Record<string, unknown> | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/dashboard/queues?')) {
        return json({ ok: true, queues: [], total: 0, limit: 500, offset: 0 });
      }
      if (url.endsWith('/queues/nightly/jobs/bulk') && method === 'POST') {
        posted = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return json({ ok: true, ids: ['bulk-1'] });
      }
      return json({ ok: false, error: url }, 404);
    }) as typeof fetch;

    const view = render(createElement(MemoryRouter, null, createElement(BulkAddJobs)));
    await settle(5);

    const queueInput = view.host.querySelector<HTMLInputElement>('#bulk-add-queue');
    const queueLabel = view.host.querySelector<HTMLLabelElement>('label[for="bulk-add-queue"]');
    expect(queueInput).not.toBeNull();
    expect(queueLabel?.textContent?.trim()).toBe('Queue');

    change(queueInput!, 'nightly');
    setTextarea(
      byName<HTMLTextAreaElement>(view.host, 'jobs-json'),
      JSON.stringify([
        {
          data: { report: 'eu' },
          backoff: { type: 'exponential', delay: 1000, maxDelay: 120_000 },
          repeat: { pattern: '0 9 * * *', tz: 'UTC', immediately: true, limit: 5 },
        },
      ])
    );
    await settle(5);

    const importBtn = [...view.host.querySelectorAll('button')].find((b) =>
      b.textContent?.startsWith('Import')
    );
    expect(importBtn?.disabled).toBe(false);
    click(importBtn!);
    await waitFor(() => posted !== null);

    expect(posted).toMatchObject({
      jobs: [
        {
          data: { report: 'eu' },
          backoff: { type: 'exponential', delay: 1000, maxDelay: 120_000 },
          repeat: { pattern: '0 9 * * *', tz: 'UTC', immediately: true, limit: 5 },
        },
      ],
    });
    view.unmount();
  });
});
