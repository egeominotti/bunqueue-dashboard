---
title: Classic Pages
description: Reference for the eleven preserved first-generation classic screens, their Pro replacements, and the Not Found route.
---

# Classic Pages

The first-generation dashboard pages remain available under `-classic` routes alongside their Pro replacements. Every route below is still reachable by direct URL.

## Classic-to-Pro route mapping

| Classic route | Classic component | Pro replacement | Key Pro additions |
| --- | --- | --- | --- |
| `/overview-classic` | `Overview` | [`/`](/guide/overview) (`OverviewPro`) | Connection banner, per-queue health grid, actionable stat cards, live Recent Activity feed. |
| `/queues-classic` | `Queues` | [`/queues`](/guide/queues) (`QueuesOverview`) | Single-call summary, inline pause/resume, keyboard shortcuts (`/` and `r`). |
| `/queues-classic/:name` | `QueueDetail` | `/queues/:name` (`QueueDetailPro`) | Active per-queue workers (`GET /queues/:q/workers`), priority buckets (`GET /queues/:q/priority-counts`), backlog sparkline, parallel fetches, Stall and DLQ config forms. |
| `/jobs-classic` | `Jobs` | [`/jobs`](/guide/jobs) (`JobsPro`) | Server-paginated single-queue view, multi-select bulk promote, cross-page export, keyboard shortcuts. |
| `/dlq-classic` | `Dlq` | [`/dlq`](/guide/dlq) (`DlqPro`) / [`/dlq-control`](/guide/dlq-control) (`DlqControl`) | Cross-queue or single-queue filtering, reason stats, expandable attempts, hardened CSV export. |
| `/cron-classic` | `Cron` | [`/cron`](/guide/cron) (`CronManager`) | Schedule creation (`timezone`, `priority`, `maxLimit`), preset chips, next-run previews. |
| `/metrics-classic` | `Metrics` | [`/metrics`](/guide/metrics) (`MetricsPro`) | Rolling 60-second throughput chart with hover crosshairs, success-rate gauge, per-queue breakdown. |
| `/workers-classic` | `Workers` | [`/workers`](/guide/workers) (`WorkersPro`) | Full registry search and pagination, full worker telemetry (`hostname`, `pid`, `concurrency`, `concurrencySlots`, `currentJob`, `uptime`), guarded stale-record cleanup. |
| `/logs-classic` | `Logs` | [`/logs`](/guide/logs) (`LogsPro`) | Failure details, copy buttons, JSON/CSV export, clear controls. |
| `/usage-classic` | `Usage` | [`/usage`](/guide/usage) (`UsagePro`) | Error-rate card, explicit ready-backlog sum, verified `/storage` health panel. |
| `/s3-classic` | `S3Backup` | [`/s3`](/guide/s3) (`S3BackupPro`) | Interactive `S3_*` builder plus agent-backed status, object listing, manual snapshots, and guarded restores. |

::: info `/queues/:name` is now `QueueDetailPro`
Drilling into any queue from Overview or Queues opens `QueueDetailPro` at `/queues/:name`. The first-generation `QueueDetail` component now lives at `/queues-classic/:name`.
:::

## Queue Detail (classic)

**Route:** `/queues-classic/:name` (`src/pages/QueueDetail.tsx`)

![Queue Detail (classic)](../screenshots/queue-detail.png)

Single-queue drill-in opened from `/queues-classic`. Displays six stat cards, a 12-row Recent Jobs table, and a Configuration panel. Verifies queue membership through `/queues/summary` before enabling Pause/Resume, exposes explicit desired-state Rate Limit and Concurrency forms (with safe-integer validation, mandatory rate window, explicit TTL mode, and typed queue-name confirmation to clear), and keeps Drain and Obliterate disabled under the flow-safety policy.

Prefer `/queues/:name` (`QueueDetailPro`) for live active per-queue workers, priority counts, backlog sparkline, and Stall/DLQ configuration, or [Queue Control](/guide/queue-control) for Queue SDK operations.

## Overview (classic)

**Route:** `/overview-classic` (`src/pages/Overview.tsx`)

![Overview (classic)](../screenshots/classic-overview.png)

Read-only summary fed by a single polled `api.overview()` call: six stat cards (Waiting, Active, Completed, Failed, DLQ, Error Rate), live throughput rates per second, a Resources card (uptime converted from milliseconds, heap, RSS, storage flag), and the first 6 workers and cron jobs. Superseded by [Overview](/guide/overview) at `/`.

## Queues (classic)

**Route:** `/queues-classic` (`src/pages/Queues.tsx`)

![Queues (classic)](../screenshots/classic-queues.png)

Read-only paginated queue list (20 rows per page) with four global header cards (Waiting, Active, Delayed, DLQ) and page-scoped name search. Clicking a row opens `/queues-classic/:name`. Superseded by [Queues](/guide/queues) at `/queues`.

## Jobs (classic)

**Route:** `/jobs-classic` (`src/pages/Jobs.tsx`)

![Jobs (classic)](../screenshots/classic-jobs.png)

Cross-queue job table with six summary cards, queue dropdown (`?queue=` supported, refreshed every 30 s), status segments, and job ID filter. "All Queues" runs only when at most 100 queues exist and displays the newest 100 jobs; above 100 queues it asks you to select one queue to prevent excessive fan-out. Cancel remains disabled for flow safety. Superseded by [Jobs Explorer](/guide/jobs) at `/jobs`.

## DLQ (classic)

**Route:** `/dlq-classic` (`src/pages/Dlq.tsx`)

![DLQ (classic)](../screenshots/classic-dlq.png)

First-generation dead-letter view over the legacy `api` client: queue picker with counts, Entries stat card, and paginated table reading the nested `{ job, enteredAt, reason, attempts[] }` entry shape. Retry all and Purge remain disabled under the fail-closed policy. Superseded by [Dead Letter Queue](/guide/dlq) and [DLQ Control](/guide/dlq-control).

## Cron (classic)

**Route:** `/cron-classic` (`src/pages/Cron.tsx`)

![Cron (classic)](../screenshots/classic-cron.png)

Paginated list (15 rows per page) of registered cron schedules showing name, queue, cron pattern or interval, next run time, execution count, and confirmed delete. Schedule creation lives in [Cron Jobs](/guide/cron) at `/cron`.

## Metrics (classic)

**Route:** `/metrics-classic` (`src/pages/Metrics.tsx`)

![Metrics (classic)](../screenshots/classic-metrics.png)

Auto-refreshing flat readout of `GET /dashboard`: per-second throughput rates, lifetime totals, memory (heap and RSS), flattened per-operation latency percentiles (`push`/`pull`/`ack` p50/p95/p99), latency averages, and internal in-memory collection sizes. Superseded by [Metrics](/guide/metrics) at `/metrics`.

## Workers (classic)

**Route:** `/workers-classic` (`src/pages/Workers.tsx`)

![Workers (classic)](../screenshots/classic-workers.png)

Read-only table of registered workers polled via `api.overview()`, client-paginated at 20 rows (with a truncation hint if the summary caps at 100 workers). Shows name, ID, queues, Active/Processed/Failed counts, and relative Last Seen timestamp. Superseded by [Workers](/guide/workers) at `/workers`.

## Logs (classic)

**Route:** `/logs-classic` (`src/pages/Logs.tsx`)

![Logs (classic)](../screenshots/classic-logs.png)

Session-scoped live SSE job-event feed with six counters (Total, Completed, Failed, Waiting, Active, rolling Throughput), queue/state/search filters, and 10-row pagination. Counters reset on reload. Superseded by [Live Logs](/guide/logs) at `/logs`.

## Usage (classic)

**Route:** `/usage-classic` (`src/pages/Usage.tsx`)

![Usage (classic)](../screenshots/classic-usage.png)

Read-only snapshot polled from `api.overview()`: four lifetime total cards (Pushed, Completed, Failed, Pulled), a Runtime card (uptime, heap, RSS, workers, crons), and a Storage card. Superseded by [Usage](/guide/usage) at `/usage`.

## S3 Backup (classic)

**Route:** `/s3-classic` (`src/pages/S3Backup.tsx`)

![S3 Backup (classic)](../screenshots/classic-s3.png)

Read-only reference showing live disk status (`GET /storage`) alongside a static table of the eight `S3_*` server environment variables and their defaults. Superseded by [S3 Backup](/guide/s3) at `/s3`.

## Not Found (404)

**Route:** `*` (`src/pages/NotFound.tsx`)

![Not found](../screenshots/not-found.png)

Any unrecognized path renders inside the normal sidebar and topbar shell with a **Back to Overview** button linking to `/`. The topbar and document title resolve to `Page not found · bunqueue` via `src/components/layout/pageTitle.ts`.

## Related pages

- [Pages & Routes](/pages): full route table for all Pro and classic pages
- [Overview](/guide/overview): default Pro home dashboard
- [Queues](/guide/queues): Pro queue list and `/queues/:name` (`QueueDetailPro`)
- [Known Issues](/known-issues): documented limits across Pro and classic screens
