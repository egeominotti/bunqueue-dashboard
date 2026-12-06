import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { getAgentBaseUrl } from '../src/components/dashboard/stores/connectionStore';
import {
  AUDIT_CSV_COLUMNS,
  auditCsvRows,
  countAuditOutcomes,
  filterAuditRows,
  toAuditRows,
} from '../src/features/audit/domain/auditView';
import { fetchAuditLog } from '../src/features/audit/infrastructure/auditApi';
import { AuditLogTable } from '../src/features/audit/ui/AuditLogTable';
import type { AuditEntry } from '../src/lib/governance';
import { AuditLog } from '../src/pages/control/AuditLog';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

const ENTRIES: AuditEntry[] = [
  {
    seq: 3,
    at: Date.UTC(2026, 0, 2, 3, 4, 7),
    surface: 'api',
    method: 'DELETE',
    path: '/jobs/job-9',
    status: 403,
    outcome: 'blocked',
    durationMs: 0,
    client: '10.0.0.7',
  },
  {
    seq: 2,
    at: Date.UTC(2026, 0, 2, 3, 4, 6),
    surface: 'agent',
    method: 'PUT',
    path: '/control/config',
    status: 500,
    outcome: 'failed',
    durationMs: 41,
    client: 'loopback',
  },
  {
    seq: 1,
    at: Date.UTC(2026, 0, 2, 3, 4, 5),
    surface: 'api',
    method: 'POST',
    path: '/queues/orders/pause',
    status: 200,
    outcome: 'ok',
    durationMs: 12,
    client: '10.0.0.5',
  },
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

describe('audit view model', () => {
  const rows = toAuditRows(ENTRIES);

  test('describes each change for people and keeps the raw request', () => {
    expect(rows.map((row) => row.action)).toEqual([
      'Cancel job',
      'Update server configuration',
      'Pause queue',
    ]);
    expect(rows[0]).toMatchObject({ target: 'job-9', request: 'DELETE /api/jobs/job-9' });
    expect(rows[2]).toMatchObject({ target: 'orders', request: 'POST /api/queues/orders/pause' });
  });

  test('filters by outcome and free text, and counts outcomes', () => {
    expect(filterAuditRows(rows, '', 'failed').map((row) => row.seq)).toEqual([2]);
    expect(filterAuditRows(rows, 'ORDERS', 'all').map((row) => row.seq)).toEqual([1]);
    expect(filterAuditRows(rows, '10.0.0.7', 'all').map((row) => row.seq)).toEqual([3]);
    expect(filterAuditRows(rows, '500', 'all').map((row) => row.seq)).toEqual([2]);
    expect(filterAuditRows(rows, 'orders', 'blocked')).toEqual([]);
    expect(countAuditOutcomes(rows)).toEqual({ total: 3, ok: 1, failed: 1, blocked: 1 });
  });

  test('CSV rows use ISO UTC time and a fixed column order', () => {
    const csv = auditCsvRows(rows);
    expect(Object.keys(csv[0] ?? {})).toEqual([...AUDIT_CSV_COLUMNS]);
    expect(csv[2]).toMatchObject({
      time: '2026-01-02T03:04:05.000Z',
      action: 'Pause queue',
      outcome: 'ok',
      status: 200,
    });
    expect(csv[1]?.target).toBe('');
    expect(csv[1]?.broker).toBe('');
  });

  test('changes sent to a server-managed broker name it in the request line and CSV', () => {
    const [row] = toAuditRows([
      {
        seq: 9,
        at: 0,
        surface: 'api',
        method: 'POST',
        path: '/queues/orders/pause',
        status: 200,
        outcome: 'ok',
        durationMs: 3,
        client: '10.0.0.8',
        broker: 'eu',
      },
    ]);
    expect(row).toMatchObject({
      action: 'Pause queue',
      request: 'POST /brokers/eu/queues/orders/pause',
    });
    expect(auditCsvRows(row ? [row] : [])[0]?.broker).toBe('eu');
    expect(filterAuditRows(row ? [row] : [], '/brokers/eu', 'all')).toHaveLength(1);
  });

  test('the table shows result, status and duration per row', () => {
    const host = mount(createElement(AuditLogTable, { rows }));
    const cells = [...host.querySelectorAll('tbody tr')].map((row) => row.textContent ?? '');
    expect(cells[0]).toContain('BLOCKED');
    expect(cells[0]).toContain('—');
    expect(cells[1]).toContain('FAILED 500');
    expect(cells[2]).toContain('OK 200');
    expect(cells[2]).toContain('orders');
  });
});

describe('audit log page', () => {
  test('fetchAuditLog reads the newest 1000 entries from the agent', async () => {
    const urls: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      urls.push(String(input));
      return Promise.resolve(Response.json({ ok: true, entries: [] }));
    }) as typeof fetch;
    await fetchAuditLog();
    expect(urls).toEqual([`${getAgentBaseUrl()}/audit?limit=1000`]);
  });

  test('renders facts, filters and the CSV export', async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        Response.json({
          ok: true,
          readOnly: true,
          persistent: false,
          capacity: 1000,
          latestSeq: 3,
          entries: ENTRIES,
        })
      )) as unknown as typeof fetch;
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
    expect(host.querySelectorAll('tbody tr')).toHaveLength(1);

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
