---
title: Dead Letter Queue
description: Triage, filter, and export failed jobs across queues while retry and purge mutations fail closed.
---

# Dead Letter Queue

Inspect, filter, and export jobs that exhausted all retries across every queue. All manual retry, bulk retry, and purge controls stay disabled to protect flow topology and custom-ID safety.

**Route:** `/dlq` (supports `?queue=<name>` deep-linking).

![Dead Letter Queue](../screenshots/dlq.png)

## What you see

Four summary cards sit above a per-queue tile grid (only queues with non-zero DLQ entries appear) and a 25-row failure table.

| Summary card | Scope | Meaning |
| --- | --- | --- |
| **Total in DLQ** | All queues | Grand total across the broker; badge reads **Healthy** at `0` and **Attention** above `0` |
| **Top Reason** | Selected queue | Most frequent failure reason (`Select a queue` until chosen) |
| **Pending Retry** | Selected queue | Entries eligible for server-side auto-retry |
| **Failure Types** | Selected queue | Number of distinct failure reasons present |

Each table row displays:

| Column | Content |
| --- | --- |
| **Job ID** | Clickable link to `/job?id=` with an inline **Copy** button |
| **Name** | Job routing name (`default` if unset) |
| **Reason** | Red badge (for example `max_attempts_exceeded`) |
| **Error** | Click to expand or collapse multi-line error text; expanded rows expose an inline **Copy** button |
| **Entered** | Relative time since entering DLQ (hover for full timestamp) |
| **Action** | Disabled retry icon (fail-closed by design) |

::: tip Job ID is the stable failure key
Bunqueue jobs can carry routing names, but names are not unique. Click any Job ID to inspect its full timeline, payload, and logs in [Job Inspector](/guide/job-inspector).
:::

## What you can do

- Click any tile in **DLQ by queue** or choose a queue in the dropdown to load its failures (the URL syncs `?queue=`).
- Narrow the visible page by **Reason**, filter by **Job ID** with the clearable search input, or sort **Newest First** / **Oldest First** (labelled `(this page)` when total entries exceed 25).
- Click any truncated error cell to expand the full message and copy it in one click.
- Click **Export page CSV** to download the visible filtered and sorted entries (`jobId`, `reason`, `error`, `enteredAt`, `attempts`). Exports apply hardened CSV formula-injection neutralization (text cells starting with `=`, `+`, `-`, `@` after optional whitespace, or leading tab/CR/LF are prefixed with `'`).

## Controls, options & behavior

- Two polls run in parallel: `GET /dashboard/queues` refreshes every **10 seconds** for **Total in DLQ**, queue tiles, and dropdown counts, while `GET /queues/:q/dlq` (25 rows per page) and `GET /queues/:q/dlq/stats` refresh on the global interval (default `3000 ms`).
- If `/dlq/stats` fails, the three per-queue summary cards degrade to `Unavailable` or a dash while the entry table and **Total in DLQ** keep working.
- Opening `/dlq` without `?queue=` automatically selects the queue with the largest DLQ count.

## Safety & limits

::: warning Retry, Retry All, and Purge All fail closed
**Retry one**, **Retry all**, and **Purge all** are permanently disabled and never send mutation requests:
- A preliminary `GET` cannot lock a later retry `POST` against generation, state, or topology changes. If the original job disappears and a new job reuses that custom ID, a retry `POST` mutates the wrong job.
- Deleting or purging DLQ entries without reverse-dependency checks can permanently strand cross-queue parent flows in `waiting-children`.
- `Queue.removeDlqJob()` accepts only `(queue, jobId)`, which cannot prove a custom ID was not reused for a newer generation, so individual permanent removal is also unexposed.
:::

- Reason filter, Job ID search, and sort operate only on the 25 rows currently loaded. Use the pager to inspect other pages, or open [Failures](/guide/native-operations) (`/failures`) to group error signatures across queues.
- Server-side `maxEntries` and `maxAge` retention can still evict DLQ entries automatically without dashboard interaction. [Queue Control](/guide/queue-control) renders both fields read-only and omits them from saves.

## Related pages

- [DLQ Control](/guide/dlq-control): inspect queue-level DLQ policies and safe read-only controls.
- [Job Inspector](/guide/job-inspector): inspect a failed job's payload, logs, and attempt timeline.
- [Search, Failures & History](/guide/native-operations): group recurring error signatures across queues and DLQs.
- [Known Issues](/known-issues): full breakdown of Bunqueue atomic-safety limits.
