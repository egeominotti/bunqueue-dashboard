---
title: Queues
description: See every queue's live job counts, pause or resume work, and open one queue to tune its limits and policies.
---

# Queues

See the live job counts of every queue, pause or resume work, and open a single queue to check its workers, backlog trend, and limits.

**Routes:** `/queues`, `/queues/:name` · **Needs:** Bunqueue HTTP API · **Keys:** `/` filter, `r` refresh

![Queues screen with live counts and a load bar for each queue](../screenshots/queues.png)

## What you can do

| Task | How |
| --- | --- |
| Find a queue | Type in the filter box. Matching ignores case. |
| Sort by backlog | Click a numeric column header. It cycles descending, ascending, then alphabetical. |
| Pause or resume one queue | Click the pause or play icon on its row. It runs at once, with no confirmation. |
| Pause or resume every queue | Click **Pause all** or **Resume all** and confirm. |
| Inspect one queue | Click its name to open `/queues/:name`. |
| Tune a queue | On `/queues/:name`, edit the rate limit, concurrency limit, **Stall detection**, or **DLQ policy** form. |

After a pause or resume, check the **Status** pill: only that row locks while the request runs, and a status line confirms the result.

## What you see

### Queue list (`/queues`)

Five summary cards sit above a table of 15 queues per page. The cards always total every queue on the broker, so filtering the table never hides backlog elsewhere.

| Card | Meaning |
| --- | --- |
| **Waiting** | Standard-priority jobs queued |
| **Prioritized** | Jobs queued with a non-zero priority |
| **Active** | Jobs running now |
| **Failed** | Recorded failed jobs (red when above 0) |
| **Paused** | Number of paused queues, not paused jobs |

Each row shows **Queue**, **Waiting**, **Prioritized**, **Active**, **Completed**, **Failed**, **Delayed**, **Status** (`Active` or `Paused`), and the pause or resume action.

### Queue detail (`/queues/:name`)

![Queue detail screen with state counts and the recent jobs of one queue](../screenshots/queue-detail.png)

| Panel | Content |
| --- | --- |
| Header | Breadcrumb `Queues / <name>` and links to **Add job**, **Metric history**, **Jobs**, and **DLQ** for this queue |
| State cards | `waiting`, `prioritized`, `active`, `delayed`, `waiting-children`, `paused`, `completed`, `failed` |
| Recent jobs | Recent job ids linked to the [Job Inspector](/guide/job-inspector), with name, state, attempts, and duration |
| Workers and priority buckets | Workers subscribed to this queue, plus a **Jobs by priority** histogram. Hidden when empty or unsupported by the broker. |
| Backlog depth | Chart of all non-terminal jobs, with a `draining`, `steady`, or `accumulating` badge |
| Limits and policies | Pause and resume, rate limit, concurrency limit, **Stall detection**, and **DLQ policy** forms |

## API calls

| Action | Request |
| --- | --- |
| List queues | `GET /queues/summary`, one request for every queue, on the global refresh interval (`3000 ms` by default) |
| Workers and priority buckets | `GET /queues/:q/workers` and `GET /queues/:q/priority-counts`, every 10 s |
| Recent jobs, stall and DLQ config | `GET /queues/:q/stall-config`, `GET /queues/:q/dlq-config`, and the recent jobs list, every 30 s |
| Pause, resume | `POST /queues/:q/pause`, `POST /queues/:q/resume` |
| Rate limit, concurrency | `PUT` or `DELETE /queues/:q/rate-limit`, `PUT` or `DELETE /queues/:q/concurrency` |
| Stall and DLQ policy | `PUT /queues/:q/stall-config`, `PUT /queues/:q/dlq-config` |

Polling stops while the tab is hidden and after an HTTP `401`. **Pause all** and **Resume all** send up to 6 requests at a time.

## Limits

::: warning Pause and resume act immediately
A single-row **Pause** or **Resume** runs without a confirmation prompt.
:::

- **Drain, Clean, and Obliterate are disabled.** Bunqueue cannot check which flows depend on a job, so deleting one could leave a parent flow stuck in `waiting-children`.
- **DLQ retention is read-only.** `maxAge` and `maxEntries` can evict entries on the broker, so the form shows them and leaves them out of saves.
- **Live means polled.** Counts can lag by up to one refresh interval. There is no push stream on this screen.
- **Pagination is client-side.** If a filter shrinks the list, the table moves to the last valid page.

## Related

- [Jobs Explorer](/guide/jobs): browse the jobs of one queue and promote delayed ones.
- [Queue Control](/guide/queue-control): the same limits and policies from a single console.
- [Workers](/guide/workers): every consumer across all queues.
- [Known Issues](/known-issues): why the destructive actions stay disabled.
