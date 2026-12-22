import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, createRef, type ReactElement, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import {
  csvEscape,
  Database,
  parseDbQueryResponse,
  QueryRunner,
} from '../src/pages/control/Database';
import { DatabaseShell } from '../src/pages/control/database/DatabaseShell';
import { loadHistory, pushHistory } from '../src/pages/control/database/dbUtils';
import { ResultsTable } from '../src/pages/control/database/ResultsTable';
import { useDatabaseController } from '../src/pages/control/database/useDatabaseController';
import { ensureDom, settle } from './domSetup';
import { changeControl } from './flow-operation-races.helpers';

ensureDom();

const realFetch = globalThis.fetch;
const mounted = new Set<() => void>();

function render(element: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  let active = true;
  const unmount = () => {
    if (!active) return;
    active = false;
    act(() => root.unmount());
    host.remove();
    mounted.delete(unmount);
  };
  mounted.add(unmount);
  act(() => root.render(element));
  return { host, unmount };
}

function buttonByText(host: ParentNode, text: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  if (!found) throw new Error(`Missing button containing "${text}"`);
  return found;
}

function reactPropsOf(el: Element): Record<string, unknown> {
  const key = Object.getOwnPropertyNames(el).find((k) => k.startsWith('__reactProps$'));
  if (!key) throw new Error('Missing React props on element');
  return (el as unknown as Record<string, Record<string, unknown>>)[key]!;
}

beforeEach(() => {
  ensureDom();
  localStorage.removeItem('bq-dash-db-history');
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: 'tok-a',
    agentToken: 'agent-a',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const unmount of [...mounted]) unmount();
  globalThis.fetch = realFetch;
  localStorage.removeItem('bq-dash-db-history');
  useConnectionStore.setState({
    baseUrl: '/api',
    agentBaseUrl: '',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Batch H — Database fixes and performance', () => {
  test('BUG #13: parseDbQueryResponse rejects non-scalar/invalid cell values', () => {
    const base = { ok: true, columns: ['a'], rowCount: 1, truncated: false, ms: 1 };
    expect(() => parseDbQueryResponse({ ...base, rows: [[{ nested: 1 }]] })).toThrow(
      'Malformed database query response'
    );
    expect(() => parseDbQueryResponse({ ...base, rows: [[Number.NaN]] })).toThrow(
      'Malformed database query response'
    );
    expect(() => parseDbQueryResponse({ ...base, rows: [[true]] })).toThrow(
      'Malformed database query response'
    );
    expect(parseDbQueryResponse({ ...base, rows: [[null]] }).rows).toEqual([[null]]);
    expect(parseDbQueryResponse({ ...base, rows: [['ok']] }).rows).toEqual([['ok']]);
    expect(parseDbQueryResponse({ ...base, rows: [[42.5]] }).rows).toEqual([[42.5]]);
  });

  test('BUG #13: pushHistory sanitizes before slicing HISTORY_MAX and csvEscape blocks leading whitespace/LF formulas', () => {
    for (let i = 1; i <= 10; i++) pushHistory(`SELECT ${i}`);
    expect(loadHistory()).toHaveLength(10);
    expect(pushHistory('x'.repeat(20_001))).toHaveLength(10);
    expect(pushHistory('')).toHaveLength(10);

    expect(csvEscape('\n=1+1')).toBe('"\'\n=1+1"');
    expect(csvEscape('  =SUM(A1:A2)')).toBe("'  =SUM(A1:A2)");
    expect(csvEscape('  +cmd')).toBe("'  +cmd");
  });

  test('BUG #13: QueryRunner calls preventDefault on Ctrl/Cmd+Enter', async () => {
    let queryCalls = 0;
    globalThis.fetch = (() => {
      queryCalls += 1;
      return Promise.resolve(
        Response.json({
          ok: true,
          columns: ['x'],
          rows: [[1]],
          rowCount: 1,
          truncated: false,
          ms: 1,
        })
      );
    }) as typeof fetch;
    const editorRef = createRef<HTMLTextAreaElement>();
    const view = render(
      createElement(QueryRunner, { sql: 'SELECT 1', setSql: () => {}, editorRef })
    );
    const textarea = view.host.querySelector('textarea')!;
    let prevented = false;
    const onKeyDown = reactPropsOf(textarea).onKeyDown as (e: unknown) => void;
    act(() => {
      onKeyDown({
        key: 'Enter',
        ctrlKey: true,
        metaKey: false,
        preventDefault: () => {
          prevented = true;
        },
      });
    });
    await settle(10);
    expect(prevented).toBe(true);
    expect(queryCalls).toBe(1);
  });

  test('BUG #8 & #13 & PERF #2: FilterBar resets, vanished table drops stale sort, schema tab pauses rows poll, typing SQL skips DatabaseShell re-render', async () => {
    let tablesList = [
      { name: 'alpha', rows: 1, columns: 2 },
      { name: 'beta', rows: 1, columns: 1 },
    ];
    const rowRequests: string[] = [];
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === '/db/tables') {
        return Promise.resolve(Response.json({ ok: true, tables: tablesList }));
      }
      if (url.pathname === '/db/info') {
        return Promise.resolve(
          Response.json({
            ok: true,
            sqliteVersion: '3.45.0',
            pageSize: 4096,
            pageCount: 10,
            journalMode: 'wal',
            freelistPages: 0,
            tables: tablesList.length,
            indexes: 0,
            fileSize: 40960,
            walSize: 0,
          })
        );
      }
      if (url.pathname.endsWith('/schema')) {
        const table = url.pathname.split('/')[3] ?? '';
        const cols = table === 'alpha' ? ['id', 'only_alpha'] : ['id'];
        return Promise.resolve(
          Response.json({
            ok: true,
            table,
            columns: cols.map((name) => ({
              name,
              type: 'TEXT',
              notNull: false,
              defaultValue: null,
              primaryKey: name === 'id',
            })),
            indexes: [],
            sql: null,
            rowCount: 1,
          })
        );
      }
      if (url.pathname.startsWith('/db/tables/')) {
        rowRequests.push(url.pathname + url.search);
        const table = url.pathname.split('/')[3] ?? '';
        const orderBy = url.searchParams.get('orderBy');
        const dir = (url.searchParams.get('dir') ?? 'asc') as 'asc' | 'desc';
        const fcol = url.searchParams.get('fcol');
        const fop = url.searchParams.get('fop');
        const fval = url.searchParams.get('fval');
        const cols = table === 'alpha' ? ['id', 'only_alpha'] : ['id'];
        const rows = table === 'alpha' ? [[1, 'v']] : [[1]];
        return Promise.resolve(
          Response.json({
            ok: true,
            table,
            columns: cols,
            rows,
            rowids: [1],
            truncatedCells: [cols.map(() => false)],
            total: 1,
            limit: 50,
            offset: 0,
            orderBy,
            dir,
            filter: fcol && fop && fval ? { column: fcol, op: fop, value: fval } : null,
          })
        );
      }
      return Promise.resolve(Response.json({ ok: true }));
    }) as typeof fetch;

    let controllerRef!: ReturnType<typeof useDatabaseController>;
    let controllerRenders = 0;
    function Harness() {
      const db = useDatabaseController();
      useLayoutEffect(() => {
        controllerRenders += 1;
        controllerRef = db;
      });
      return createElement(DatabaseShell, { db });
    }

    const view = render(createElement(Harness));
    await settle(25);

    const filterInput = view.host.querySelector<HTMLInputElement>(
      '[name="database-filter-value"]'
    )!;
    changeControl(filterInput, 'hello');
    act(() => buttonByText(view.host, 'alpha').click());
    await settle(10);
    expect(view.host.querySelector<HTMLInputElement>('[name="database-filter-value"]')?.value).toBe(
      ''
    );

    act(() => buttonByText(view.host, 'Query').click());
    const textarea = view.host.querySelector<HTMLTextAreaElement>('[name="database-sql-query"]')!;
    expect(textarea.value).toBe('SELECT * FROM "alpha" LIMIT 100');
    const rendersBeforeTyping = controllerRenders;
    changeControl(textarea, 'SELECT 123');
    expect(textarea.value).toBe('SELECT 123');
    expect(controllerRenders).toBe(rendersBeforeTyping);

    act(() =>
      view.host.querySelector<HTMLButtonElement>('button[aria-label="Sort by only_alpha"]')!.click()
    );
    await settle(15);
    expect(rowRequests.some((r) => r.includes('orderBy=only_alpha'))).toBe(true);

    rowRequests.length = 0;
    act(() => buttonByText(view.host, 'schema').click());
    await settle(20);
    expect(rowRequests).toHaveLength(0);

    act(() => buttonByText(view.host, 'data').click());
    await settle(15);
    rowRequests.length = 0;
    tablesList = [{ name: 'beta', rows: 1, columns: 1 }];
    await act(async () => {
      await controllerRef.refetchTables();
    });
    await settle(20);
    expect(rowRequests.some((r) => r.includes('/db/tables/beta'))).toBe(true);
    expect(rowRequests.some((r) => r.includes('orderBy=only_alpha'))).toBe(false);

    const rtView = render(
      createElement(ResultsTable, { columns: ['body'], rows: [['z'.repeat(1000)]] })
    );
    expect(rtView.host.querySelector<HTMLSpanElement>('tbody span[title]')?.title.length).toBe(256);
    expect((ResultsTable as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo')
    );

    const dbView = render(createElement(Database));
    await settle(10);
    expect(dbView.host.textContent).toContain('Database');
  });
});
