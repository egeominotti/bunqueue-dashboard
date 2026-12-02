import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGlobalModalStore } from '@/components/dashboard/stores/globalModalStore';
import { BqError, bq, type DbFilter } from '@/lib/bq';
import { useControlConnectionEpoch } from '@/lib/controlConnectionEpoch';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import type { QuerySeed } from './QueryRunner';
import {
  type DbDetailSelection,
  type DbRowsIdentity,
  dbDetailMatchesPage,
  dbRowsMatchIdentity,
  parseDbRowsResponse,
} from './rowModel';
import type { ColMeta, Sort, Tab } from './types';
import { useDatabaseExport } from './useDatabaseExport';

const PAGE_SIZE = 50;

interface TableView {
  page: number;
  sort: Sort;
  filter: DbFilter | null;
}

const EMPTY_VIEW: TableView = { page: 0, sort: null, filter: null };

const nextSortDir = (s: Sort, col: string): Sort =>
  s?.col !== col ? { col, dir: 'asc' } : s.dir === 'asc' ? { col, dir: 'desc' } : null;

export function useDatabaseController() {
  const connectionEpoch = useControlConnectionEpoch();
  const [table, setTable] = useScopedState(connectionEpoch, '');
  const [tab, setTab] = useScopedState<Tab>(connectionEpoch, 'data');
  const [filterResetCount, setFilterResetCount] = useScopedState(connectionEpoch, 0);
  const [detailSelection, setDetailSelection] = useScopedState<DbDetailSelection | null>(
    connectionEpoch,
    null
  );
  const activeModal = useGlobalModalStore((s) => s.active);
  const requestModal = useGlobalModalStore((s) => s.request);
  const releaseModal = useGlobalModalStore((s) => s.release);
  const [sqlSeed, setSqlSeed] = useState<QuerySeed | null>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => useGlobalModalStore.getState().release('database-row'), []);

  const {
    data: tablesRes,
    error: tablesError,
    loading: tablesLoading,
    refetch: refetchTables,
  } = usePolledData((signal) => bq.db.tables(signal), [], { intervalMs: 10000 });
  const tables = useMemo(() => tablesRes?.tables ?? [], [tablesRes]);
  const dbMissing = tablesError instanceof BqError && tablesError.status === 404;

  const {
    data: info,
    error: infoError,
    refetch: refetchInfo,
  } = usePolledData(
    (signal) => (dbMissing ? Promise.resolve(null) : bq.db.info(signal)),
    [dbMissing],
    {
      intervalMs: 15000,
    }
  );

  const selected =
    table && (!tablesRes || tables.some((t) => t.name === table)) ? table : tables[0]?.name || '';
  const viewScope = `${connectionEpoch}\u0000${selected}`;
  const [view, setView] = useScopedState<TableView>(viewScope, EMPTY_VIEW);
  const { page, sort, filter } = view;

  const {
    data: schema,
    error: schemaError,
    refetch: refetchSchema,
  } = usePolledData(
    (signal) => (selected ? bq.db.schema(selected, signal) : Promise.resolve(null)),
    [selected],
    { intervalMs: 30000 }
  );
  const colMeta: ColMeta = useMemo(() => {
    const m: ColMeta = {};
    if (schema?.table === selected) {
      for (const c of schema.columns) m[c.name] = { type: c.type, primaryKey: c.primaryKey };
    }
    return m;
  }, [schema, selected]);

  const filterKey = filter ? JSON.stringify([filter.column, filter.op, filter.value]) : '';
  const fetcher = useCallback(
    async (signal: AbortSignal) => {
      if (!selected || tab !== 'data') return null;
      const expected: DbRowsIdentity = {
        table: selected,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        orderBy: sort?.col,
        dir: sort?.dir ?? 'asc',
        filter: filter ?? undefined,
      };
      const response: unknown = await bq.db.rows(
        selected,
        PAGE_SIZE,
        expected.offset,
        sort?.col,
        sort?.dir,
        filter ?? undefined,
        signal
      );
      return parseDbRowsResponse(response, expected);
    },
    [selected, tab, page, sort, filter]
  );
  const {
    data: validatedRows,
    error: rowsError,
    loading: rowsLoading,
    refetch: refetchRows,
  } = usePolledData(fetcher, [selected, tab, page, sort, filterKey], { intervalMs: 6000 });
  const currentRowsIdentity: DbRowsIdentity = {
    table: selected,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
    orderBy: sort?.col,
    dir: sort?.dir ?? 'asc',
    filter: filter ?? undefined,
  };
  const viewMatches = !!validatedRows && dbRowsMatchIdentity(validatedRows, currentRowsIdentity);
  const identityError =
    validatedRows && !viewMatches
      ? new Error('Database rows identity no longer matches the selected table and page.')
      : null;
  const visibleRowsError = rowsError ?? identityError;
  const data = !visibleRowsError && viewMatches ? validatedRows : null;
  const detailMatches =
    detailSelection !== null &&
    activeModal === 'database-row' &&
    data !== null &&
    dbDetailMatchesPage(detailSelection, data);
  const detail = detailMatches ? detailSelection : null;
  if (detailSelection !== null && !detailMatches) {
    setDetailSelection(null);
  }

  useEffect(() => {
    if (detail === null) releaseModal('database-row');
  }, [detail, releaseModal]);

  const setPage = useCallback(
    (nextPage: number) => setView((c) => ({ ...c, page: nextPage })),
    [setView]
  );
  const setFilter = useCallback(
    (nextFilter: DbFilter | null) => setView((c) => ({ ...c, page: 0, filter: nextFilter })),
    [setView]
  );

  const clampedPage =
    data && data.total > 0 && data.rows.length === 0 && page > 0
      ? Math.max(0, Math.ceil(data.total / PAGE_SIZE) - 1)
      : page;
  if (clampedPage !== page) {
    setView((c) => ({ ...c, page: clampedPage }));
  }

  const selectTable = useCallback(
    (name: string) => {
      setTable(name);
      setTab('data');
      setView(EMPTY_VIEW);
      setDetailSelection(null);
      setFilterResetCount((c) => c + 1);
    },
    [setDetailSelection, setFilterResetCount, setTab, setTable, setView]
  );

  const cycleSort = useCallback(
    (col: string) => {
      setDetailSelection(null);
      setView((c) => ({ ...c, page: 0, sort: nextSortDir(c.sort, col) }));
    },
    [setDetailSelection, setView]
  );

  const queryThisTable = useCallback(() => {
    const q = `SELECT * FROM "${selected.replaceAll('"', '""')}" LIMIT 100`;
    setSqlSeed((prev) => ({ token: (prev?.token ?? 0) + 1, sql: q }));
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
    const focusEditor = () => {
      editorRef.current?.focus();
      editorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    };
    if (raf) raf(focusEditor);
    else focusEditor();
  }, [selected]);

  const anyTruncated = useMemo(() => !!data?.truncatedCells.some((r) => r.some(Boolean)), [data]);
  const { exportBusy, exportPage, exportTable, msg } = useDatabaseExport({
    data,
    filter,
    page,
    selected,
    sort,
  });

  return {
    activeModal,
    anyTruncated,
    colMeta,
    connectionEpoch,
    cycleSort,
    data,
    dbMissing,
    detail,
    editorRef,
    exportBusy,
    exportPage,
    exportTable,
    filter,
    filterResetCount,
    info,
    infoError,
    msg,
    page,
    pageSize: PAGE_SIZE,
    queryThisTable,
    refetchInfo,
    refetchRows,
    refetchSchema,
    refetchTables,
    requestModal,
    rowsLoading,
    schema,
    schemaError,
    selectTable,
    selected,
    setDetailSelection,
    setFilter,
    setPage,
    setTab,
    sort,
    sqlSeed,
    tab,
    tables,
    tablesError,
    tablesLoading,
    visibleRowsError,
  };
}

export type DatabaseController = ReturnType<typeof useDatabaseController>;
