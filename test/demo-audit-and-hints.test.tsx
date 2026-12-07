import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { describeAuditAction } from '../shared/governancePolicy';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { API_ROOTS, demoApiResponse } from '../src/lib/demo/api';
import { formatNumber } from '../src/lib/format';
import type { AuditEntry } from '../src/lib/governance';
import { MAX_EVENTS } from '../src/lib/useActivityStream';
import { AddJob } from '../src/pages/control/AddJob';
import { BulkAddJobs } from '../src/pages/control/BulkAddJobs';
import { Logs } from '../src/pages/Logs';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const origState = useConnectionStore.getState();
const cleanups: Array<() => void> = [];

function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(createElement(MemoryRouter, null, element)));
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  return host;
}

/** One page of queues out of `total`, shaped as the broker returns it. */
function serveQueues(total: number) {
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const params = new URL(String(input), 'http://srv').searchParams;
    const limit = Number(params.get('limit') ?? 500);
    const offset = Number(params.get('offset') ?? 0);
    const count = Math.min(limit, Math.max(0, total - offset));
    return Promise.resolve(
      Response.json({
        ok: true,
        queues: Array.from({ length: count }, (_, index) => ({
          name: `queue-${offset + index}`,
          waiting: 0,
          delayed: 0,
          active: 0,
          dlq: 0,
          paused: false,
        })),
        total,
        limit,
        offset,
        timestamp: 1,
      })
    );
  }) as typeof fetch;
}

beforeEach(() =>
  useConnectionStore.setState({ baseUrl: 'http://srv', token: '', refreshMs: 60_000 })
);
afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState(origState, true);
});

type AuditPage = {
  entries: AuditEntry[];
  total: number;
  latestSeq: number;
  counts: { total: number; ok: number; failed: number; blocked: number };
};
const audit = (search = '') => demoApiResponse('/audit', 'GET', search) as unknown as AuditPage;

describe('demo audit trail', () => {
  test('answers the audit route with newest-first, recognizable changes', () => {
    expect(API_ROOTS.has('audit')).toBe(true);
    const page = audit('?limit=50');
    expect(page.entries).toHaveLength(50);
    expect(page.total).toBe(page.latestSeq);
    expect(page.entries[0]?.seq).toBe(page.latestSeq);
    expect(page.counts.total).toBe(page.total);
    expect(page.counts.ok + page.counts.failed + page.counts.blocked).toBe(page.total);
    expect(page.counts.failed).toBeGreaterThan(0);
    // The demo is read-write, and only read-only mode blocks a change.
    expect(page.counts.blocked).toBe(0);
    expect((demoApiResponse('/audit', 'GET', '') as { readOnly: boolean }).readOnly).toBe(false);
    // Every sample is a change the dashboard can name, never a raw request line.
    for (const entry of audit().entries) {
      expect(describeAuditAction(entry.surface, entry.method, entry.path).action).not.toContain(
        '/'
      );
    }
  });

  test('filters and pages like the control agent', () => {
    const all = audit();
    const second = audit('?limit=50&offset=50');
    expect(second.entries).toHaveLength(all.total - 50);
    expect(second.entries[0]?.seq).toBe(all.latestSeq - 50);

    const failed = audit('?outcome=failed&limit=2');
    expect(failed.total).toBe(all.counts.failed);
    expect(failed.entries).toHaveLength(2);
    expect(failed.entries.every((entry) => entry.outcome === 'failed')).toBe(true);
    expect(failed.counts).toEqual(all.counts);
    expect(audit('?outcome=blocked').total).toBe(0);

    const text = audit('?q=backup');
    expect(text.total).toBeGreaterThan(0);
    expect(text.entries.every((entry) => entry.path.includes('backup'))).toBe(true);
    expect(audit('?outcome=nope&q=no-such-change').total).toBe(0);
  });
});

describe('lists that cover part of the data say so', () => {
  const hint = `Suggestions cover the first 500 of ${formatNumber(1200)} queues`;

  test('Add Job and Bulk Add name how many queues the suggestions cover', async () => {
    serveQueues(1200);
    const single = mount(createElement(AddJob));
    const bulk = mount(createElement(BulkAddJobs));
    await settle(20);
    expect(single.querySelectorAll('datalist option')).toHaveLength(500);
    expect(single.textContent).toContain(hint);
    expect(bulk.textContent).toContain(hint);
  });

  test('no hint when every queue is suggested', async () => {
    serveQueues(3);
    const single = mount(createElement(AddJob));
    await settle(20);
    expect(single.querySelectorAll('datalist option')).toHaveLength(3);
    expect(single.textContent).not.toContain('Suggestions cover');
  });

  test('classic Logs states how many streamed events it searches', async () => {
    serveQueues(0);
    const host = mount(createElement(Logs));
    await settle(15);
    expect(host.textContent).toContain(`cover the last ${MAX_EVENTS} streamed events`);
  });
});
