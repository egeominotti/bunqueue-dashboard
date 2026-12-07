import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { matchesAuditFilter } from '../shared/auditFilter';
import {
  AUDIT_CSV_COLUMNS,
  auditCsvRows,
  countAuditOutcomes,
  toAuditRows,
} from '../src/features/audit/domain/auditView';
import { AuditLogTable } from '../src/features/audit/ui/AuditLogTable';
import type { AuditEntry } from '../src/lib/governance';
import { ensureDom } from './domSetup';

ensureDom();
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
    const seqs = (query: string, outcome: 'all' | 'ok' | 'failed' | 'blocked') =>
      ENTRIES.filter((entry) => matchesAuditFilter(entry, query, outcome)).map(
        (entry) => entry.seq
      );
    expect(seqs('', 'failed')).toEqual([2]);
    expect(seqs('ORDERS', 'all')).toEqual([1]);
    expect(seqs('pause queue', 'all')).toEqual([1]);
    expect(seqs('10.0.0.7', 'all')).toEqual([3]);
    expect(seqs('500', 'all')).toEqual([2]);
    expect(seqs('orders', 'blocked')).toEqual([]);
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
    expect(row && matchesAuditFilter(row, '/brokers/eu', 'all')).toBe(true);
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
