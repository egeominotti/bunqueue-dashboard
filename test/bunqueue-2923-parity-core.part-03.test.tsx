import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { buildCronBody, CronManager } from '../src/pages/control/CronManager';
import {
  button,
  byName,
  change,
  click,
  installStableFixHooks,
  json,
  render,
  waitFor,
} from './control-pages-stable-fixes.helpers';
import { cronValues } from './mutating-forms-fixes.helpers';

installStableFixHooks();
const realFetch = globalThis.fetch;
const realConfirm = window.confirm;

beforeEach(() => {
  useConnectionStore.setState({
    baseUrl: 'http://cron-parity.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
  window.confirm = () => true;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  window.confirm = realConfirm;
});

describe('Bunqueue 2.9.23 CronManager parity & UX', () => {
  test('buildCronBody supports structured backoff with optional maxDelay and rejects invalid combos', () => {
    const exp = buildCronBody(
      cronValues({
        jobBackoff: '1000',
        jobBackoffType: 'exponential',
        jobBackoffMaxDelay: '60000',
      })
    );
    expect(exp.ok).toBe(true);
    if (exp.ok) {
      expect(exp.body.jobOptions?.backoff).toEqual({
        type: 'exponential',
        delay: 1000,
        maxDelay: 60_000,
      });
    }

    const fixed = buildCronBody(
      cronValues({ jobBackoff: '2500', jobBackoffType: 'fixed', jobBackoffMaxDelay: '' })
    );
    expect(fixed.ok).toBe(true);
    if (fixed.ok) {
      expect(fixed.body.jobOptions?.backoff).toEqual({ type: 'fixed', delay: 2500 });
    }

    // A strategy with a blank delay uses the server default delay, like bunqueue does.
    const defaulted = buildCronBody(cronValues({ jobBackoff: '', jobBackoffType: 'exponential' }));
    expect(defaulted.ok).toBe(true);
    if (defaulted.ok) {
      expect(defaulted.body.jobOptions?.backoff).toEqual({ type: 'exponential', delay: 1000 });
    }
    expect(
      buildCronBody(
        cronValues({ jobBackoff: '1000', jobBackoffType: '', jobBackoffMaxDelay: '5000' })
      ).ok
    ).toBe(false);
    expect(
      buildCronBody(
        cronValues({
          jobBackoff: '1000',
          jobBackoffType: 'exponential',
          jobBackoffMaxDelay: '86400001',
        })
      ).ok
    ).toBe(false);
  });

  test('renders queue datalist, cron preset chips, structured backoff controls, and enriched CronTable', async () => {
    let postedCron: Record<string, unknown> | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/queues/summary') && method === 'GET') {
        return json([
          {
            name: 'reports',
            paused: false,
            counts: { waiting: 1, prioritized: 0, active: 0, completed: 0, failed: 0, delayed: 0 },
          },
          {
            name: 'emails',
            paused: false,
            counts: { waiting: 2, prioritized: 0, active: 0, completed: 0, failed: 0, delayed: 0 },
          },
        ]);
      }
      if (url.endsWith('/crons') && method === 'GET') {
        return json({
          ok: true,
          crons: [
            {
              name: 'nightly-digest',
              jobName: 'send-digest',
              queue: 'reports',
              schedule: '0 9 * * *',
              repeatEvery: null,
              nextRun: Date.UTC(2026, 5, 1, 9, 0, 0),
              executions: 3,
              maxLimit: 25,
              timezone: 'Europe/Rome',
              priority: 7,
            },
          ],
        });
      }
      if (url.endsWith('/crons') && method === 'POST') {
        postedCron = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return json({
          ok: true,
          cron: {
            name: postedCron.name,
            queue: postedCron.queue,
            jobName: postedCron.jobName,
            priority: postedCron.priority,
            timezone: postedCron.timezone,
            maxLimit: postedCron.maxLimit,
            nextRun: Date.now() + 60_000,
            executions: 0,
          },
        });
      }
      return json({ ok: false, error: url }, 404);
    }) as typeof fetch;

    const view = render(createElement(MemoryRouter, null, createElement(CronManager)));
    await waitFor(
      () =>
        view.host.textContent?.includes('nightly-digest') === true &&
        view.host.querySelectorAll('datalist option').length >= 2
    );

    const options = [...view.host.querySelectorAll<HTMLOptionElement>('datalist option')].map(
      (opt) => opt.value
    );
    expect(options).toEqual(['reports', 'emails']);

    const queueLink = view.host.querySelector<HTMLAnchorElement>('table a[href="/queues/reports"]');
    expect(queueLink?.textContent).toBe('reports');
    const tableText = view.host.querySelector('table')?.textContent ?? '';
    expect(tableText).toContain('Europe/Rome');
    expect(tableText).toContain('7');
    expect(tableText).toContain('25');

    for (const [label, expectedExpr] of [
      ['Every 5m', '*/5 * * * *'],
      ['Hourly', '0 * * * *'],
      ['Daily 09:00', '0 9 * * *'],
      ['Midnight', '0 0 * * *'],
    ] as const) {
      click(button(view.host, label));
      expect(byName<HTMLInputElement>(view.host, 'cron-expression').value).toBe(expectedExpr);
    }

    change(byName(view.host, 'cron-name'), 'morning-sync');
    change(byName(view.host, 'cron-queue'), 'emails');
    click(button(view.host, 'Daily 09:00'));
    click(button(view.host, '+ Advanced options'));
    change(byName(view.host, 'cron-job-backoff'), '1500');
    change(byName(view.host, 'cron-job-backoff-strategy'), 'exponential');
    change(byName(view.host, 'cron-job-backoff-max-delay'), '45000');

    act(() => {
      view.host
        .querySelector('form')!
        .dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    await waitFor(() => postedCron !== null);

    expect(postedCron).toMatchObject({
      name: 'morning-sync',
      queue: 'emails',
      schedule: '0 9 * * *',
      jobOptions: {
        backoff: { type: 'exponential', delay: 1500, maxDelay: 45_000 },
      },
    });
    view.unmount();
  });
});
