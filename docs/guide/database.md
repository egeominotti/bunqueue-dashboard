---
title: Database
description: Browse tables, inspect schemas, filter rows, run read-only SQL, and export CSV snapshots from Bunqueue's SQLite database.
---

# Database

Browse and query the Bunqueue server's SQLite database through the control agent. Every operation is read-only, so nothing on this screen changes data or asks for confirmation.

**Route:** `/database` · **Needs:** Control agent · **Keys:** `⌘Enter` or `Ctrl+Enter` run query, `Escape` close row drawer

![Database screen with SQLite tables, rows, and the query box](../screenshots/database.png)

## What you can do

| Task | How |
| --- | --- |
| Browse a table | Select it in the left list. Rows load 50 per page. |
| Sort | Click a column header. It cycles ascending, descending, off. |
| Filter the whole table | Set a column, an operator (`contains`, `=`, `≠`), and a value in the **Filter** bar. The agent filters server-side; **Clear** resets it. |
| Read a full row | Click **View** on the row. Close the drawer with `×`, the backdrop, or `Escape`. |
| Inspect the schema | Open the **Schema** tab. |
| Export the visible rows | Click **Export page** to download the current 50-row grid as CSV. |
| Export the whole table | Click **Export table** to download one point-in-time CSV of the filtered and sorted view. |
| Run SQL | Type a query and click **Run**, or **Explain** for its plan. **Query** on a table pre-fills a `SELECT`. |
| Reuse a query | Click a **History** chip: the last 10 successful queries, stored in the browser. |
| Save query results | Click **CSV** or **JSON** above the result grid. Duplicate SQL column names stay intact in JSON. |

## What you see

| Area | Content |
| --- | --- |
| Header | A **read-only** badge and five cards: **SQLite** version, **On disk** size including WAL, **Journal** mode, **Tables**, and **Indexes**. |
| Table list | Every table with its live row count. |
| **Data** tab | **PK** badges, declared column types, faint italic `NULL` markers, and amber `…` chips on shortened cells. |
| **Schema** tab | Columns, constraints, indexes, and the original `CREATE TABLE` DDL with a copy button. |
| Row drawer | Untruncated cell values with a copy button per column. |
| **Query** panel | The SQL editor, **History** chips, and the result grid. |

### How exports stay consistent

- **One snapshot.** **Export table** runs in a single read-only SQLite transaction on the agent, so concurrent WAL writes cannot mix into the file.
- **Streaming.** The agent streams the CSV in 64 KiB slabs as `text/csv; charset=utf-8` with `Content-Length`, `no-store`, and `nosniff`. The `X-Bunqueue-Db-Export-{Version,Table,Rows,Bytes,Cap}` headers describe the result.
- **Spreadsheet-safe.** Page and table exports prefix `'` to any value that starts with a formula trigger, before RFC 4180 quoting. Triggers are `=`, `+`, `-`, and `@` (also after leading whitespace), and a leading tab, CR, or LF. Numeric SQLite values stay numeric.

## API calls

Every call goes to the control agent's `/db/*` routes (`:6800` by default), never to the Bunqueue HTTP API.

| Action | Request |
| --- | --- |
| Summary cards | `GET /db/info`, every 15 s |
| Table list | `GET /db/tables`, every 10 s |
| Schema | `GET /db/tables/:t/schema`, every 30 s |
| Rows | `GET /db/tables/:t`, every 6 s |
| Row drawer | `GET /db/tables/:t/cell` |
| Export table | `GET /db/tables/:t/export` |
| Run, Explain | `POST /db/query` |

## Limits

- **SQLite only.** The screen reports unavailable when `BUNQUEUE_STORAGE_DRIVER=postgres` is active, or before the database file exists.
- **Read-only twice over.** Custom SQL must start with `SELECT`, `WITH`, `EXPLAIN`, `VALUES`, or `PRAGMA`, and the agent opens SQLite read-only. Both block a write before it runs.
- **500 result rows.** Query results stop at 500 rows and show a `≥ 500 rows` badge when cut.
- **Shortened cells.** Grid cells stop at 2,000 characters and BLOBs show their byte size. The row drawer reads up to 1,000,000 characters.
- **Shortened export values.** In **Export table**, TEXT over 2,000 UTF-8 bytes becomes its first 2,000 SQLite characters plus `…`, and a BLOB becomes `<blob N B>`.
- **Export caps.** An export stops at the first cap it reaches: 200,000 data rows or a 16 MiB response body, complete CSV records only. The child response ceiling is 32 MiB.
- **Deadlines.** Every read runs in a disposable child process: 5 s for reads and queries, 15 s for CSV exports. The agent kills it on timeout, disconnect, or agent exit, so a slow scan never blocks process control.
- **Concurrency.** At most 2 reads and 1 export run at once. Up to 32 page reads wait in a fair queue within the 5 s deadline; a custom query that hits the limit fails at once with HTTP `429`.
- **Locked database.** Read connections set `PRAGMA busy_timeout = 2000`, so a read waits up to 2 s for a lock before it fails.
- **Column types.** The agent collects declared column types in the same execution as the rows, through `statement.declaredTypes`.

## Related

- [Server Control](/guide/server): start Bunqueue to create the SQLite database and watch WAL size.
- [Control Agent](/agent): agent authentication (`AGENT_TOKEN`) and worker isolation.
- [S3 Backup](/guide/s3): transactional SQLite backups and stopped-server restore.
- [Workflow Engine](/guide/workflows): Workflow SQLite persistence.
