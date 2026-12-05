import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { bq } from '@/lib/bq';
import {
  currentControlConnectionEpoch,
  useControlConnectionEpoch,
} from '@/lib/controlConnectionEpoch';
import { formatNumber } from '@/lib/format';
import { useScopedState } from '@/lib/useScopedState';
import {
  dbConnectionIdentity,
  download,
  loadHistory,
  pushHistory,
  toCsv,
  writeHistory,
} from './dbUtils';
import { ResultsTable } from './ResultsTable';
import { parseDbQueryResponse } from './rowModel';

export { parseDbQueryResponse } from './rowModel';

export interface QuerySeed {
  token: number;
  sql: string;
}

const DEFAULT_SQL = "SELECT name FROM sqlite_master WHERE type = 'table'";

export function QueryRunner({
  sql: controlledSql,
  setSql: setControlledSql,
  seed,
  editorRef,
}: {
  sql?: string;
  setSql?: (s: string) => void;
  seed?: QuerySeed | null;
  editorRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const connectionIdentity = useConnectionStore(dbConnectionIdentity);
  const connectionEpoch = useControlConnectionEpoch();
  const [draft, setDraft] = useState(() => ({
    token: seed?.token ?? 0,
    sql: seed?.sql ?? DEFAULT_SQL,
  }));
  const seedToken = seed?.token ?? 0;
  const sql =
    controlledSql !== undefined
      ? controlledSql
      : seed && seed.token !== draft.token
        ? seed.sql
        : draft.sql;
  const setSql = useCallback(
    (next: string) => {
      if (setControlledSql) setControlledSql(next);
      else setDraft({ token: seedToken, sql: next });
    },
    [setControlledSql, seedToken]
  );
  const [running, setRunning] = useScopedState(connectionEpoch, false);
  const [visibleError, setVisibleError] = useScopedState<string | null>(connectionEpoch, null);
  const [history, setHistory] = useState<string[]>(loadHistory);
  const [visibleResult, setVisibleResult] = useScopedState<{
    columns: string[];
    rows: unknown[][];
    rowCount: number;
    truncated: boolean;
    ms: number;
  } | null>(connectionEpoch, null);
  const gen = useRef(0);
  const activeQuery = useRef<{ generation: number; epoch: number; abort: AbortController } | null>(
    null
  );
  useLayoutEffect(() => {
    gen.current++;
    activeQuery.current?.abort.abort();
    activeQuery.current = null;
    return () => {
      // oxlint-disable-next-line react/exhaustive-deps -- the shared generation ref invalidates this request on cleanup
      gen.current++;
      activeQuery.current?.abort.abort();
      activeQuery.current = null;
    };
  }, [connectionEpoch]);

  const run = async (text = sql, persist = true) => {
    const query = text.trim();
    if (!query || activeQuery.current?.epoch === connectionEpoch) return;
    if (activeQuery.current && activeQuery.current.epoch !== connectionEpoch) {
      activeQuery.current.abort.abort();
      activeQuery.current = null;
    }
    const my = ++gen.current;
    const target = connectionIdentity;
    const myEpoch = connectionEpoch;
    const controller = new AbortController();
    activeQuery.current = { generation: my, epoch: myEpoch, abort: controller };
    setRunning(true);
    setVisibleError(null);
    const isStillCurrent = () =>
      my === gen.current &&
      currentControlConnectionEpoch() === myEpoch &&
      dbConnectionIdentity(useConnectionStore.getState()) === target;
    try {
      const r = parseDbQueryResponse(await bq.db.query(text, controller.signal));
      if (!isStillCurrent()) return;
      setVisibleResult(r);
      if (persist) setHistory(pushHistory(query));
    } catch (e) {
      if (!isStillCurrent()) return;
      setVisibleResult(null);
      setVisibleError((e as Error).message);
    } finally {
      if (activeQuery.current?.generation === my) activeQuery.current = null;
      if (isStillCurrent()) setRunning(false);
    }
  };
  // Explain runs the plan but must not pollute history with the prefixed string.
  const explain = () => {
    const text = sql.trim();
    if (text) run(`EXPLAIN QUERY PLAN ${text}`, false);
  };
  const clearHistory = () => {
    writeHistory([]);
    setHistory([]);
  };

  return (
    <Card className="mt-6">
      <CardHeader
        title="Query"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={running || !sql.trim()} onClick={explain}>
              Explain
            </Button>
            <Button
              size="sm"
              variant="accent"
              disabled={running || !sql.trim()}
              onClick={() => run()}
            >
              {running ? 'Running…' : 'Run'}
            </Button>
          </div>
        }
      />
      <textarea
        name="database-sql-query"
        autoComplete="off"
        ref={editorRef}
        value={sql}
        onChange={(e) => setSql(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            run();
          }
        }}
        rows={3}
        spellCheck={false}
        aria-label="SQL query"
        placeholder="SELECT … — read-only: writes are rejected by the engine"
        className="w-full resize-y rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/30"
      />
      <p className="mt-1 text-[0.786rem] text-faint">⌘/Ctrl+Enter runs. Connection is read-only.</p>

      {history.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[0.786rem] uppercase tracking-wider text-faint">History</span>
          {history.map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setSql(h)}
              title={h}
              className="max-w-56 truncate rounded-md border border-line bg-surface-2 px-2 py-1 font-mono text-[0.786rem] text-muted transition-colors hover:border-line-strong hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              {h}
            </button>
          ))}
          <button
            type="button"
            onClick={clearHistory}
            className="rounded-md px-2 py-1 text-[0.786rem] text-faint transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            Clear
          </button>
        </div>
      )}

      {/* Always-mounted live region so the first result/error is announced. */}
      <div aria-live="polite">
        {visibleError && (
          <p role="alert" className="mt-3 text-xs text-danger">
            {visibleError}
          </p>
        )}
        {visibleResult && !visibleError && (
          <div className="mt-4">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <p className="text-xs text-faint">
                {visibleResult.truncated ? '≥ ' : ''}
                {formatNumber(visibleResult.rowCount)} row
                {visibleResult.rowCount === 1 ? '' : 's'} · {formatNumber(visibleResult.ms)} ms
                {visibleResult.truncated && (
                  <span className="text-warning"> — showing first {visibleResult.rows.length}</span>
                )}
              </p>
              {visibleResult.rows.length > 0 && (
                <div className="ml-auto flex gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      download(
                        'query-results.csv',
                        'text/csv',
                        toCsv(visibleResult.columns, visibleResult.rows)
                      )
                    }
                  >
                    CSV
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      const keys = uniqueColumnKeys(visibleResult.columns);
                      download(
                        'query-results.json',
                        'application/json',
                        JSON.stringify(
                          visibleResult.rows.map((r) =>
                            Object.fromEntries(keys.map((k, i) => [k, r[i]]))
                          ),
                          null,
                          2
                        )
                      );
                    }}
                  >
                    JSON
                  </Button>
                </div>
              )}
            </div>
            {visibleResult.rows.length > 0 ? (
              <ResultsTable columns={visibleResult.columns} rows={visibleResult.rows} />
            ) : (
              <p className="text-xs text-faint">Query returned no rows.</p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function uniqueColumnKeys(columns: readonly string[]): string[] {
  const used = new Set<string>();
  return columns.map((name) => {
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
    let suffix = 2;
    while (used.has(`${name}_${suffix}`)) suffix += 1;
    const candidate = `${name}_${suffix}`;
    used.add(candidate);
    return candidate;
  });
}
