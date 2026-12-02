---
title: Queues
description: Monitor all queues in one table, pause or resume work, and drill into per-queue workers, priority buckets, backlog trends, and policies.
---

# Queues

Inspect live job counts across every queue, pause or resume traffic, and drill into `/queues/:name` for per-queue workers, priority buckets, backlog sparklines, and policy forms.

**Routes:** `/queues` (list) and `/queues/:name` (`QueueDetailPro`). Press `/` to focus search and `r` to refresh.

![Queues](../screenshots/queues.png)

## What you see

### Queues list (`/queues`)

Five fleet-wide summary cards sit above a searchable, sortable table showing 15 queues per page.

| Summary card | Meaning |
| --- | --- |
| **Waiting** | Standard-priority jobs queued across all queues |
| **Prioritized** | Non-zero-priority jobs queued across all queues |
| **Active** | Jobs currently running across all queues |
| **Failed** | Recorded failed jobs across all queues (red when above 0) |
| **Paused** | Count of paused **queues** (not paused jobs) |

Each row shows **Queue** (click to open `/queues/:name`), **Waiting**, **Prioritized**, **Active**, **Completed**, **Failed**, **Delayed**, **Status** (`Active` or `Paused`), and **Actions** (pause or resume button).

::: tip Totals ignore your search filter
The five summary cards always total every queue on the broker so filtering the table never hides backlog elsewhere.
:::

### Queue detail (`/queues/:name`)

Clicking any row opens `QueueDetailPro` with clickable Topbar breadcrumbs (`Queues / <name>`) and header links to **Add job**, **Metric history** (`/metrics/history?queue=:name`), **Jobs**, and **DLQ**.

- Eight state cards cover `waiting`, `prioritized`, `active`, `delayed`, `waiting-children`, `paused`, `completed`, and `failed`.
- Recent jobs lists recent IDs linked to `/job?id=` with inline copy buttons, job name, state, attempts, and duration.
- Queue workers & priority buckets shows active workers subscribed to this queue (`GET /queues/:q/workers`) with copyable worker IDs and concurrency/job counters, plus active priority buckets (`GET /queues/:q/priority-counts`) and a **Jobs by priority** histogram.
- Backlog depth renders an interactive `AreaChart` tracking total non-terminal depth (`waiting + prioritized + active + delayed + waiting-children + paused`) with a `draining`, `steady`, or `accumulating` badge and pointer hover readouts.
- Lifecycle, limits, and policy panels expose Pause/Resume, rate and concurrency limits, **Stall detection**, and **DLQ policy** forms.

## What you can do

- Click a row's pause or play icon to pause or resume that single queue immediately. Only that row locks while the request runs, and a status line confirms the outcome.
- Click **Pause all** or **Resume all** in the `/queues` header to freeze or unfreeze every eligible queue (asks for confirmation and fans out up to 6 requests concurrently).
- Type in the clearable filter box to match queue names (case-insensitive) and click numeric column headers to cycle `descending`, `ascending`, and alphabetical order.
- Open `/queues/:name` to tune rate limits, concurrency limits, stall detection, and safe DLQ policy fields.

## Controls, options & behavior

| Setting | Behavior |
| --- | --- |
| **List endpoint** | `GET /queues/summary` (single request, no per-queue fan-out) |
| **Detail endpoints** | `GET /queues/:q/workers` and `GET /queues/:q/priority-counts` (10 s poll, hidden when empty or unsupported), plus recent jobs and stall/DLQ config (30 s poll) |
| **Mutations** | `POST /queues/:q/pause`, `POST /queues/:q/resume`, and rate, concurrency, stall, and DLQ config updates |
| **Polling and shortcuts** | Global refresh interval (default `3000 ms`), pauses while hidden or on HTTP 401; `/` focuses search and `r` refreshes |
| **Pagination** | 15 queues per page (client-side), clamping automatically to the last valid page if filtering shrinks the list |

## Safety & limits

::: warning Pause and Resume act immediately; Drain, Clean, and Obliterate fail closed
Single-row **Pause** and **Resume** run without a confirmation prompt, so verify the **Status** pill afterward. **Drain**, **Clean**, and **Obliterate** stay visible but permanently disabled because Bunqueue cannot inspect reverse flow dependencies; deleting a referenced job can permanently strand a parent flow in `waiting-children`.
:::

- DLQ retention fields (`maxAge` and `maxEntries`) can destructively evict entries on the broker, so the DLQ policy form shows them read-only and omits them from saves.
- The **Live** badge reflects polled freshness, not push streaming. Counts can lag reality by up to one refresh interval.

## Related pages

- [Jobs Explorer](/guide/jobs): browse server-paginated jobs and promote delayed items in a queue.
- [Queue Control](/guide/queue-control): manage rate limits, stall detection, and DLQ policies from a dropdown view.
- [Workers](/guide/workers): inspect full consumer telemetry across all queues.
- [Known Issues](/known-issues): full rationale for disabled flow-destructive actions.
