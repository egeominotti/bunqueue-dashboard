import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { matchesAuditFilter } from '../shared/auditFilter';
import { getAgentBaseUrl } from '../src/components/dashboard/stores/connectionStore';
import { AUDIT_CSV_COLUMNS, countAuditOutcomes } from '../src/features/audit/domain/auditView';
import { fetchAllAuditEntries, fetchAuditLog } from '../src/features/audit/infrastructure/auditApi';
import type { AuditEntry } from '../src/lib/governance';
import { AuditLog } from '../src/pages/control/AuditLog';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

const entry = (seq: number, patch: Partial<AuditEntry> = {}): AuditEntry => ({
  seq,
  at: Date.UTC(2026, 0, 2, 3, 4, seq % 60),
  surface: 'api',
  method: 'POST',
  path: '/queues/orders/pause',
  status: 200,
  outcome: 'ok',
  durationMs: 12,
  client: '10.0.0.5',
  ...patch,
});

const ENTRIES: AuditEntry[] = [
  entry(3, { method: 'DELETE', path: '/jobs/job-9', status: 403, outcome: 'blocked' }),
  entry(2, {
    surface: 'agent',
    method: 'PUT',
    path: '/control/config',
    status: 500,
    outcome: 'failed',
  }),
  entry(1),
];

function mount(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(element));
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  return host;
}

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
});

describe('audit log page', () => {
  /** Answers like the agent: filters, pages and counts on its side. */
  function agentFetch(entries: AuditEntry[], urls: string[] = []) {
    return ((input: RequestInfo | URL) => {
      urls.push(String(input));
      const params = new URL(String(input)).searchParams;
      const outcome = (params.get('outcome') ?? 'all') as 'all' | 'ok' | 'failed' | 'blocked';
      const matching = entries.filter((entry) =>
        matchesAuditFilter(entry, params.get('q') ?? '', outcome)
      );
      const offset = Number(params.get('offset') ?? 0);
      return Promise.resolve(
        Response.json({
          ok: true,
          readOnly: true,
          persistent: false,
          capacity: 1000,
          latestSeq: entries.length,
          entries: matching.slice(offset, offset + Number(params.get('limit'))),
          total: matching.length,
          counts: countAuditOutcomes(entries),
        })
      );
    }) as typeof fetch;
  }

  test('fetchAuditLog asks the agent for one filtered page', async () => {
    const urls: string[] = [];
    globalThis.fetch = agentFetch([], urls);
    await fetchAuditLog({ page: 0, query: '', outcome: 'all' });
    await fetchAuditLog({ page: 2, query: ' orders ', outcome: 'failed' });
    expect(urls).toEqual([
      `${getAgentBaseUrl()}/audit?limit=50`,
      `${getAgentBaseUrl()}/audit?limit=50&offset=100&outcome=failed&q=orders`,
    ]);
  });

  test('fetchAllAuditEntries walks every page and stops on agents without paging', async () => {
    const many = Array.from({ length: 2300 }, (_, index) => entry(2300 - index));
    const urls: string[] = [];
    globalThis.fetch = agentFetch(many, urls);
    expect(await fetchAllAuditEntries({ query: '', outcome: 'all' })).toHaveLength(2300);
    expect(urls.map((url) => new URL(url).searchParams.get('offset'))).toEqual([
      null,
      '1000',
      '2000',
    ]);

    let calls = 0;
    globalThis.fetch = (() => {
      calls += 1;
      return Promise.resolve(Response.json({ ok: true, entries: ENTRIES }));
    }) as unknown as typeof fetch;
    expect(await fetchAllAuditEntries({ query: '', outcome: 'all' })).toHaveLength(3);
    expect(calls).toBe(1);
  });

  test('pages through every retained entry, 50 at a time', async () => {
    const many = Array.from({ length: 120 }, (_, index) =>
      entry(120 - index, { path: `/queues/q${120 - index}/pause` })
    );
    const urls: string[] = [];
    globalThis.fetch = agentFetch(many, urls);
    const host = mount(createElement(MemoryRouter, null, createElement(AuditLog)));
    await settle();
    expect(host.querySelectorAll('tbody tr')).toHaveLength(50);
    expect(host.textContent).toContain('1–50 of 120 changes');
    expect(host.textContent).toContain('120 retained');

    const next = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === 'Next'
    );
    act(() => next?.click());
    await settle();
    expect(urls.at(-1)).toContain('offset=50');
    expect(host.textContent).toContain('51–100 of 120 changes');
    expect(host.querySelector('tbody tr')?.textContent).toContain('q70');
  });

  test('renders facts, filters on the agent and exports every match as CSV', async () => {
    const urls: string[] = [];
    globalThis.fetch = agentFetch(ENTRIES, urls);
    const host = mount(createElement(MemoryRouter, null, createElement(AuditLog)));
    await settle();

    expect(host.textContent).toContain('Read-only');
    expect(host.textContent).toContain('memory only');
    expect(host.textContent).toContain('DASHBOARD_AUDIT_LOG');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(3);

    const outcome = host.querySelector<HTMLSelectElement>('select[aria-label="Result"]');
    act(() => {
      (outcome as HTMLSelectElement).value = 'blocked';
      outcome?.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    await settle();
    expect(urls.at(-1)).toContain('outcome=blocked');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(host.textContent).toContain('1 of 3 match');

    const files: Blob[] = [];
    const names: string[] = [];
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = window.HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (blob) => {
      files.push(blob as Blob);
      return 'blob:audit-test';
    };
    URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
      names.push(this.download);
    };
    try {
      const exportButton = [...host.querySelectorAll('button')].find((button) =>
        button.textContent?.includes('Export CSV')
      );
      act(() => exportButton?.click());
      await settle();
      expect(urls.at(-1)).toContain('limit=1000&outcome=blocked');
      expect(names[0]).toMatch(/^bunqueue-audit-\d{4}-\d{2}-\d{2}T\d{6}\.csv$/);
      const csv = await files[0]?.text();
      expect(csv?.split('\n')[0]).toBe(AUDIT_CSV_COLUMNS.join(','));
      expect(csv).toContain('Cancel job');
      expect(csv).not.toContain('Pause queue');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      window.HTMLAnchorElement.prototype.click = origClick;
    }
  });

  test('explains an empty trail', async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        Response.json({
          ok: true,
          readOnly: false,
          persistent: true,
          capacity: 500,
          latestSeq: 0,
          entries: [],
        })
      )) as unknown as typeof fetch;
    const host = mount(createElement(MemoryRouter, null, createElement(AuditLog)));
    await settle();
    expect(host.textContent).toContain('No changes recorded yet');
    expect(host.textContent).toContain('Read-write');
    expect(host.textContent).toContain('full history in the audit file');
  });
});
