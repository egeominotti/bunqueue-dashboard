import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { JobsPro } from '../src/pages/control/JobsPro';
import { settle } from './domSetup';
import {
  json,
  mount,
  setupPolishTestEnv,
  teardownPolishTestEnv,
} from './ui-ux-pages-polish.helpers';

beforeEach(setupPolishTestEnv);
afterEach(teardownPolishTestEnv);

const DOWN = 'bunqueue unreachable at http://127.0.0.1:6790 (connection refused)';

async function renderJobs() {
  const { host } = mount(
    createElement(MemoryRouter, { initialEntries: ['/jobs'] }, createElement(JobsPro))
  );
  await settle(30);
  return host;
}

describe('Jobs Explorer first-run and offline states', () => {
  test('shows one banner, not two, when Bunqueue itself does not answer', async () => {
    let calls = 0;
    globalThis.fetch = (() => {
      calls += 1;
      return Promise.resolve(json({ ok: false, error: DOWN }, 502));
    }) as unknown as typeof fetch;
    const host = await renderJobs();
    const banners = [...host.querySelectorAll('[role="status"], [role="alert"]')].filter((el) =>
      el.textContent?.includes("Can't reach Bunqueue")
    );
    expect(banners).toHaveLength(1);
    expect(banners[0]?.textContent).toContain(
      "Can't reach Bunqueue at http://127.0.0.1:6790 (connection refused)."
    );
    expect(host.textContent).not.toContain('bunqueue unreachable');

    // Its Retry asks for both the queue list and the totals again.
    const before = calls;
    const retry = [...(banners[0]?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Retry'
    );
    retry?.click();
    await settle(30);
    expect(calls - before).toBeGreaterThanOrEqual(2);
  });

  test('invites a first job on a broker with no queues instead of "Select a queue"', async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/queues/summary')) return Promise.resolve(json([]));
      return Promise.resolve(json({ ok: true, stats: {} }));
    }) as unknown as typeof fetch;
    const host = await renderJobs();
    expect(host.textContent).not.toContain('Select a queue.');
    expect(host.textContent).toContain('No queues yet');
    const add = [...host.querySelectorAll('tbody a')].find(
      (a) => a.getAttribute('href') === '/add-job'
    );
    expect(add?.textContent).toContain('Add a job');
  });
});
