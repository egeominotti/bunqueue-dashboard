import type { Database } from 'bun:sqlite';
import {
  ident,
  jsonCell,
  openDb,
  READ_ONLY_REFUSAL,
  safeIntegers,
  translateDbError,
} from './core';
import { MAX_ROWS, type DbQueryResult } from './types';

const READ_ONLY_LEAD = /^(?:SELECT|WITH|EXPLAIN|VALUES|PRAGMA)\b/;
// `PRAGMA name = value` always sets something. SQLite would refuse it on the
// read-only connection, but with misleading errors such as "disk I/O error".
const PRAGMA_ASSIGNMENT = /^PRAGMA\s+[\w.]+\s*=/i;
const DUP_VIEW = '__bq_query_columns';

function withoutLeadingComments(sql: string): string {
  return sql.replace(/^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/, '');
}

function leadingKeyword(sql: string): string {
  return withoutLeadingComments(sql).slice(0, 12).toUpperCase();
}

/** Let SQLite disambiguate colliding output names through a private TEMP view. */
function disambiguateColumns(
  db: Database,
  sql: string
): { stmt: ReturnType<Database['query']>; cols: string[] } | null {
  try {
    // query().run() compiles one statement; db.run() would execute a trailing
    // statement that the leading-keyword allowlist cannot see.
    db.query(`CREATE TEMP VIEW ${ident(DUP_VIEW)} AS ${sql.replace(/;\s*$/, '')}`).run();
    const columns = (
      db.query(`PRAGMA table_info(${ident(DUP_VIEW)})`).all() as { name: string }[]
    ).map((column) => column.name);
    return { stmt: db.query(`SELECT * FROM ${ident(DUP_VIEW)}`), cols: columns };
  } catch {
    return null;
  }
}

/** Synchronous read-only query implementation used inside a disposable Worker. */
export function dbQuery(path: string, sql: string): DbQueryResult {
  const trimmed = sql.trim();
  if (!trimmed) throw new Error('Empty query');
  if (!READ_ONLY_LEAD.test(leadingKeyword(trimmed))) {
    throw new Error(
      'Only read-only SELECT / WITH / EXPLAIN / VALUES / PRAGMA queries are allowed here.'
    );
  }
  if (PRAGMA_ASSIGNMENT.test(withoutLeadingComments(trimmed))) throw new Error(READ_ONLY_REFUSAL);
  const db = openDb(path);
  try {
    const started = performance.now();
    let statement: ReturnType<Database['query']>;
    let columns: string[];
    try {
      statement = db.query(trimmed);
      columns = statement.columnNames;
      const hasDuplicateNames = new Set(columns).size !== columns.length;
      if (statement.declaredTypes.length > columns.length || hasDuplicateNames) {
        const disambiguated = disambiguateColumns(db, trimmed);
        if (disambiguated) {
          statement = disambiguated.stmt;
          columns = disambiguated.cols;
        }
      }
    } catch (error) {
      throw translateDbError(error);
    }
    safeIntegers(statement);
    const rows: unknown[][] = [];
    let truncated = false;
    try {
      for (const row of statement.iterate() as IterableIterator<Record<string, unknown>>) {
        if (rows.length >= MAX_ROWS) {
          truncated = true;
          break;
        }
        rows.push(columns.map((column) => jsonCell(row[column])));
      }
    } catch (error) {
      throw translateDbError(error);
    }
    const milliseconds = performance.now() - started;
    return {
      columns,
      rows,
      rowCount: rows.length,
      truncated,
      ms: Math.round(milliseconds * 10) / 10,
    };
  } finally {
    db.close();
  }
}
