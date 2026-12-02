import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueueOperationsPanel } from '../src/features/queue-operations/ui/QueueOperationsPanel';
import { JobsPro } from '../src/pages/control/JobsPro';
import { DlqConfigForm } from '../src/pages/control/queue/DlqConfigForm';
import { QueueDetailPro } from '../src/pages/control/QueueDetailPro';
import { S3BackupPro } from '../src/pages/control/S3BackupPro';
import { settle } from './domSetup';
import {
  json,
  mount,
  setupPolishTestEnv,
  teardownPolishTestEnv,
} from './ui-ux-pages-polish.helpers';

beforeEach(setupPolishTestEnv);
afterEach(teardownPolishTestEnv);

describe('Wave 3 U2 — JobsPro, QueueDetailPro workers/priority & 2.9.23 copy', () => {
  test('JobsPro/JobsTable deep-links ID without Inspect job collision, adds CopyButton, + Add job & queue pill link', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.endsWith('/queues/summary')) {
        return Promise.resolve(
          json([
            {
              name: 'orders',
              paused: false,
              counts: {
                waiting: 1,
                prioritized: 0,
                active: 0,
                completed: 0,
                failed: 0,
                delayed: 0,
              },
            },
          ])
        );
      }
      if (u.includes('/jobs/list')) {
        return Promise.resolve(
          json({
            ok: true,
            jobs: [
              { id: 'job-99', name: 'charge', state: 'waiting', priority: 5, createdAt: 1000 },
            ],
          })
        );
      }
      return Promise.resolve(json({ ok: false }, 503));
    }) as typeof fetch;

    const { host } = mount(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jobs?queue=orders'] },
        createElement(JobsPro)
      )
    );
    await settle(25);
    expect(host.querySelector('a[href="/add-job?queue=orders"]')).not.toBeNull();
    const idLinks = [...host.querySelectorAll('a[href="/job?id=job-99"]')];
    expect(idLinks).toHaveLength(2);
    expect(
      idLinks.filter((a) => (a.getAttribute('aria-label') ?? '').startsWith('Inspect job '))
    ).toHaveLength(1);
    expect(
      idLinks.some((a) => a.textContent?.trim() === 'job-99' && !a.getAttribute('aria-label'))
    ).toBe(true);
    expect(host.querySelector('a[href="/queues/orders"]')?.textContent).toBe('orders');
    expect(host.querySelector('button[aria-label="Copy to clipboard"]')).not.toBeNull();
  });

  test('QueueDetailPro renders + Add job, Metric history, StatusBadge + CopyButton, and 2.9.23 queueWorkers/priorityCounts', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.endsWith('/queues/summary')) {
        return Promise.resolve(
          json([
            {
              name: 'orders',
              paused: false,
              counts: {
                waiting: 3,
                prioritized: 1,
                active: 1,
                completed: 5,
                failed: 0,
                delayed: 0,
              },
            },
          ])
        );
      }
      if (u.includes('/dashboard/queues/orders')) {
        return Promise.resolve(
          json({
            ok: true,
            name: 'orders',
            paused: false,
            counts: {
              waiting: 3,
              prioritized: 1,
              active: 1,
              completed: 5,
              failed: 0,
              delayed: 0,
              'waiting-children': 0,
              paused: 0,
            },
            priorityCounts: {},
          })
        );
      }
      if (u.includes('/jobs/list')) {
        return Promise.resolve(
          json({
            ok: true,
            jobs: [{ id: 'recent-1', name: 'pack', state: 'active', attempts: 1, maxAttempts: 3 }],
          })
        );
      }
      if (u.endsWith('/queues/orders/workers')) {
        return Promise.resolve(
          json({
            ok: true,
            workers: [
              {
                id: 'qw-1',
                name: 'orders-worker',
                queues: ['orders'],
                concurrency: 4,
                registeredAt: 1,
                lastSeen: 2,
                activeJobs: 1,
                processedJobs: 12,
                failedJobs: 1,
              },
            ],
          })
        );
      }
      if (u.endsWith('/queues/orders/priority-counts')) {
        return Promise.resolve(json({ ok: true, queue: 'orders', counts: { '10': 2, '0': 0 } }));
      }
      return Promise.resolve(json({ ok: false }, 404));
    }) as typeof fetch;

    const { host } = mount(
      createElement(
        MemoryRouter,
        { initialEntries: ['/queues/orders'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/queues/:name', element: createElement(QueueDetailPro) })
        )
      )
    );
    await settle(30);
    expect(host.querySelector('a[href="/add-job?queue=orders"]')).not.toBeNull();
    expect(host.querySelector('a[href="/metrics/history?queue=orders"]')).not.toBeNull();
    expect(host.querySelector('button[aria-label="Copy to clipboard"]')).not.toBeNull();
    expect(host.innerHTML).toContain('bg-blue-500/10');
    expect(host.textContent).toContain('orders-worker');
    expect(host.textContent).toContain('p10');
  });

  test('S3BackupPro, DlqConfigForm & QueueOperationsPanel reference Bunqueue 2.9.23', async () => {
    const s3 = mount(createElement(S3BackupPro));
    expect(s3.host.textContent).toContain('Configure and operate Bunqueue 2.9.23 S3 backups.');

    const dlq = mount(
      createElement(DlqConfigForm, {
        queue: 'orders',
        config: {
          autoRetry: false,
          autoRetryInterval: 60000,
          maxAutoRetries: 3,
          maxAge: null,
          maxEntries: 1000,
        },
        onSaved: () => {},
      })
    );
    expect(dlq.host.textContent).toContain('Bunqueue v2.9.23');

    const qops = mount(
      createElement(QueueOperationsPanel, {
        queue: 'orders',
        repository: {
          limits: async () => ({
            queue: 'orders',
            rateLimit: null,
            concurrency: null,
            rateLimitTtl: -2,
            maxed: false,
            groups: [],
          }),
          pauseGroup: async () => ({ ok: true }),
          resumeGroup: async () => ({ ok: true }),
          groupPendingJobs: async () => [],
          deduplicationJobId: async () => null,
          clearDeduplication: async () => ({ ok: true }),
          metrics: async () => ({ ok: true, metrics: { completed: null, failed: null } }),
          priorityCounts: async () => ({}),
          events: async () => [],
        } as unknown as Parameters<typeof QueueOperationsPanel>[0]['repository'],
      })
    );
    await settle(15);
    expect(qops.host.textContent).toContain('Live Bunqueue 2.9.23');
  });
});
