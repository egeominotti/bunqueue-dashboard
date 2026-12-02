---
title: Database
description: Browse tables, inspect schemas, filter rows, run read-only SQL queries, and export transactional CSV snapshots from Bunqueue's SQLite database.
---

# Database

Browse and query your Bunqueue server's SQLite database through the local control agent. Every operation is strictly read-only, with transactional CSV exports and time-boxed child processes.

**Route:** `/database`

![Database](../screenshots/database.png)

## What you see

A **read-only** badge sits in the header above five summary cards (**SQLite** version, **On disk** size including WAL, **Journal** mode, **Tables**, and **Indexes**), a left table list with live row counts, a **Data / Schema** viewer on the right, and a **Query** panel below.

- **Data tab:** 50 rows per page, sortable headers (ascending, descending, off), **PK** badges, declared column types, faint italic `NULL` markers, amber `…` truncation chips, and a server-side **Filter** bar (`contains`, `=`, `≠`, with **Clear**).
- **Schema tab:** columns, constraints, indexes, and the original `CREATE TABLE` DDL with a copy button.
- **Row drawer:** click **View** on a row to inspect untruncated cell values (up to 1,000,000 characters) with copy buttons on each column. Close it with `×`, the backdrop, or `Escape`.
- **Query runner:** write read-only SQL, press **Run** (`⌘/Ctrl+Enter`) or **Explain**, click **History** chips (last 10 successful browser-local queries), and download results as **CSV** or **JSON**.

## What you can do

- Select any table from the left list to browse pages, sort columns, or filter the entire table server-side.
- Click **Export current page** to download the visible 50-row grid as CSV, or click **Export table** to stream a single point-in-time CSV of the filtered and sorted view from one read-only SQLite transaction on the agent.
- Click **Query** on a table to pre-fill a `SELECT`, inspect plans with **Explain**, or download up to 500 result rows as CSV or JSON (duplicate SQL column names stay intact in JSON exports).

::: tip Strictly read-only
Nothing on this page modifies the database or asks for confirmation. Both the agent statement allowlist and SQLite's read-only open mode block write queries before they execute.
:::

## Controls, options & behavior

### SQLite engine and export behavior

- **Statement allowlist:** custom SQL must start with `SELECT`, `WITH`, `EXPLAIN`, `VALUES`, or `PRAGMA`.
- **WAL resilience and column types:** read-only connections set `PRAGMA busy_timeout = 2000` and collect declared column types in one execution via `statement.declaredTypes`.
- **64 KiB slab CSV streaming:** full-table exports stream in 64 KiB slabs inside a single read-only SQLite transaction (`text/csv; charset=utf-8` with `Content-Length`, `X-Bunqueue-Db-Export-{Version,Table,Rows,Bytes,Cap}`, `no-store`, and `nosniff`), preventing concurrent WAL writes from mixing snapshots.
- **Spreadsheet-safe CSVs:** both page and agent exports neutralize formula triggers (`=`, `+`, `-`, `@`, including after leading whitespace, plus leading tab, CR, or LF) by prefixing `'` before RFC 4180 quoting, while leaving numeric SQLite values numeric.

::: details Agent endpoints and polling
All calls target the local control agent (`:6800`, `/db/*`), never the Bunqueue HTTP API:
- `GET /db/info` (~15 s), `GET /db/tables` (~10 s), `GET /db/tables/:t/schema` (~30 s), `GET /db/tables/:t` (~6 s)
- `GET /db/tables/:t/cell` (when opening the row drawer)
- `GET /db/tables/:t/export` (on **Export table**)
- `POST /db/query` (on **Run** or **Explain**)
:::

## Safety & limits

| Constraint | Limit or behavior |
| --- | --- |
| **Storage driver** | **SQLite-only.** Reports unavailable when `BUNQUEUE_STORAGE_DRIVER=postgres` is active or before the database file exists. |
| **Query results** | Capped at **500 rows** (`≥ 500 rows` badge when truncated). |
| **Cell truncation** | Grid cells shorten at **2,000 characters** (BLOBs show byte size); agent full-table CSV shortens TEXT over 2,000 UTF-8 bytes to the first 2,000 SQLite characters plus `…` and renders BLOBs as `<blob N B>`; the row drawer reads up to **1,000,000 characters**. |
| **Export caps** | Stops at the first cap reached: **200,000 data rows** or **16 MiB** response body (complete CSV records only), with a **32 MiB** child-response ceiling. |
| **Process deadlines** | Every read runs in a disposable child process (killed on timeout, disconnect, or agent exit): **5 s** for reads and queries, **15 s** for CSV exports. |
| **Concurrency** | At most **2 concurrent reads** and **1 concurrent export**. Up to **32** ordinary page reads wait in a fair queue within the 5 s deadline; custom SQL queries reject overload immediately with HTTP `429`. Process-control routes stay responsive during slow scans. |

## Related pages

- [Server Control](/guide/server): start Bunqueue to create the SQLite database and monitor WAL size
- [Control Agent](/agent): agent authentication (`AGENT_TOKEN`) and worker isolation
- [S3 Backup](/guide/s3): transactional SQLite backups and stopped-server restore
- [Workflow Engine](/guide/workflows): Workflow SQLite persistence
