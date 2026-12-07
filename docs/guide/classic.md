---
title: Classic Pages
description: Find the eleven first-generation screens kept under -classic routes, what each one shows, and the current screen that replaces it.
---

# Classic Pages

The first-generation screens stay reachable under `-classic` routes, next to the current screens that replaced them. Open one by direct URL when you need the old layout.

**Routes:** eleven `-classic` routes and the `*` fallback · **Needs:** Bunqueue HTTP API

## What you can do

Open a classic route by URL, or use the current screen that replaced it.

| Classic route | Current screen | What the current screen adds |
| --- | --- | --- |
| `/overview-classic` | [Overview](/guide/overview) at `/` | Connection banner, busiest-queue table, linked totals, live **Recent Activity** feed. |
| `/queues-classic` | [Queues](/guide/queues) at `/queues` | Single-call summary, inline pause and resume, `/` and `r` shortcuts. |
| `/queues-classic/:name` | [Queues](/guide/queues) at `/queues/:name` | Active workers (`GET /queues/:q/workers`), priority buckets (`GET /queues/:q/priority-counts`), backlog sparkline, parallel fetches, Stall and DLQ config forms. |
| `/jobs-classic` | [Jobs Explorer](/guide/jobs) at `/jobs` | Server-paginated single-queue view, multi-select bulk promote, cross-page export, keyboard shortcuts. |
| `/dlq-classic` | [Dead Letter Queue](/guide/dlq) at `/dlq`, [DLQ Control](/guide/dlq-control) at `/dlq-control` | Cross-queue or single-queue filtering, reason stats, expandable attempts, hardened CSV export. |
| `/cron-classic` | [Cron Jobs](/guide/cron) at `/cron` | Schedule creation (`timezone`, `priority`, `maxLimit`), preset chips, next-run previews. |
| `/metrics-classic` | [Metrics](/guide/metrics) at `/metrics` | Rolling 60-second throughput chart with hover crosshairs, success-rate gauge, per-queue breakdown. |
| `/workers-classic` | [Workers](/guide/workers) at `/workers` | Registry search and pagination, guarded stale-record cleanup. Worker telemetry: `hostname`, `pid`, `concurrency`, `concurrencySlots`, `currentJob`, `uptime`. |
| `/logs-classic` | [Live Logs](/guide/logs) at `/logs` | Failure details, copy buttons, JSON and CSV export, clear controls. |
| `/usage-classic` | [Usage](/guide/usage) at `/usage` | Error-rate card, explicit ready-backlog sum, verified `/storage` health panel. |
| `/s3-classic` | [S3 Backup](/guide/s3) at `/s3` | Interactive `S3_*` builder, agent-backed status, object listing, manual snapshots, guarded restores. |

A queue opened from Overview or Queues goes to the current detail screen at `/queues/:name`. The classic detail screen opens from `/queues-classic` and lives at `/queues-classic/:name`.

## What you see

### Queue Detail (`/queues-classic/:name`)

![Classic Queue Detail screen](../screenshots/classic-queue-detail.png)

Stat cards (Waiting, Paused, Active, Completed, Failed, Delayed, Error Rate), a 12-row Recent Jobs table, and a Configuration panel. Pause and Resume stay disabled until `/queues/summary` confirms the queue exists. The Rate Limit and Concurrency forms set an explicit desired state: safe-integer validation, a mandatory rate window, an explicit TTL mode, and a typed queue name to clear a limit.

Prefer `/queues/:name` for live workers, priority counts, the backlog sparkline, and Stall and DLQ configuration, or [Queue Control](/guide/queue-control) for Queue SDK operations.

### Overview (`/overview-classic`)

![Classic Overview screen](../screenshots/classic-overview.png)

A read-only summary with six stat cards: Waiting, Active, Completed, Failed, DLQ, and Error Rate. Below them: live throughput rates per second, a Resources card (uptime, heap, RSS, storage flag), and the first 6 workers and cron jobs.

### Queues (`/queues-classic`)

![Classic Queues screen](../screenshots/classic-queues.png)

A read-only queue list, 20 rows per page, with four global header cards (Waiting, Active, Delayed, DLQ). The name search covers the current page only. Click a row to open `/queues-classic/:name`.

### Jobs (`/jobs-classic`)

![Classic Jobs screen](../screenshots/classic-jobs.png)

A cross-queue job table with six summary cards, a queue dropdown (refreshed every 30 s, `?queue=` supported), status segments, and a job id filter.

### DLQ (`/dlq-classic`)

![Classic DLQ screen](../screenshots/classic-dlq.png)

A queue picker with counts, an Entries stat card, and a paginated table that reads the nested `{ job, enteredAt, reason, attempts[] }` entry shape.

### Cron (`/cron-classic`)

![Classic Cron screen](../screenshots/classic-cron.png)

Registered cron schedules, 15 rows per page: name, queue, cron pattern or interval, next run time, execution count, and a confirmed delete.

### Metrics (`/metrics-classic`)

![Classic Metrics screen](../screenshots/classic-metrics.png)

A flat, auto-refreshing readout of throughput rates per second, lifetime totals, and heap and RSS memory. It also lists `push`, `pull`, and `ack` latency at p50, p95, and p99, latency averages, and the sizes of internal in-memory collections.

### Workers (`/workers-classic`)

![Classic Workers screen](../screenshots/classic-workers.png)

A read-only table of registered workers, 20 rows per page: name, id, queues, Active, Processed, and Failed counts, and a relative Last Seen time.

### Logs (`/logs-classic`)

![Classic Logs screen](../screenshots/classic-logs.png)

A live job-event feed with six counters (Total, Completed, Failed, Waiting, Active, rolling Throughput), queue, state, and search filters, and 10 rows per page.

### Usage (`/usage-classic`)

![Classic Usage screen](../screenshots/classic-usage.png)

A read-only snapshot: four lifetime total cards (Pushed, Completed, Failed, Pulled), a Runtime card (uptime, heap, RSS, workers, crons), and a Storage card.

### S3 Backup (`/s3-classic`)

![Classic S3 Backup screen](../screenshots/classic-s3.png)

A read-only reference: live disk status next to a static table of the eight `S3_*` server environment variables and their defaults.

### Not Found (`*`)

![The page shown for an unknown route](../screenshots/not-found.png)

Any unrecognized path renders inside the normal sidebar and top bar, with a **Back to Overview** button that links to `/`. The top bar and document title read `Page not found · bunqueue`.

## API calls

| Screen | Request |
| --- | --- |
| Overview, Metrics, Workers, Usage | `GET /dashboard`, one polled call |
| Queues | `GET /dashboard/queues` with `limit` and `offset`, plus `GET /dashboard` for the header cards |
| Queue Detail | `GET /queues/summary`, then `POST /queues/:q/pause` or `POST /queues/:q/resume` |
| DLQ | `GET /queues/:q/dlq` with `limit` and `offset` |
| Cron | `GET /crons`, `DELETE /crons/:name` |
| Logs | `GET /events`, or `GET /events/queues/:q` with a queue filter (Server-Sent Events) |
| S3 Backup | `GET /storage` |

## Limits

- **Reachable by URL only.** Classic screens have no sidebar entry, because the current screens cover every primary task.
- **Destructive actions stay disabled.** Drain and Obliterate (Queue Detail), Cancel (Jobs), and Retry all and Purge (DLQ) fail closed under the flow-safety policy.
- **All Queues stops at 100 queues.** Classic Jobs loads up to 40 recent jobs per queue and pages through them, across all queues only when at most 100 queues exist. Above that it asks you to select one queue, to prevent excessive request fan-out.
- **100 workers.** Classic Workers pages through the summary's worker list in the browser, and shows a hint when that summary is capped at 100 workers.
- **Session-scoped logs.** Classic Logs holds only events streamed in this session. Counters reset on reload.
- **No schedule creation.** Classic Cron lists and deletes schedules. Create them in [Cron Jobs](/guide/cron) at `/cron`.

## Related

- [Pages & Routes](/pages): the full route table, with the component behind each route.
- [Overview](/guide/overview): the current home screen.
- [Queues](/guide/queues): the current queue list and the `/queues/:name` detail screen.
- [Known Issues](/known-issues): documented limits across current and classic screens.
