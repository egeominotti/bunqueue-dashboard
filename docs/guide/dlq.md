---
title: Dead Letter Queue
description: Inspect, filter, and export the jobs that exhausted their retries across every queue, with retry and purge kept disabled.
---

# Dead Letter Queue

Inspect, filter, and export the jobs that exhausted their retries, across every queue. Retry and purge stay disabled here to protect flow topology and custom-ID safety.

**Route:** `/dlq` (accepts `?queue=<name>`) · **Needs:** Bunqueue HTTP API

![Dead Letter Queue screen with failed jobs and their reasons](../screenshots/dlq.png)

## What you can do

| Task | How |
| --- | --- |
| Load the failures of a queue | Click a tile in **DLQ by queue**, or choose the queue in the dropdown. The URL syncs `?queue=`. |
| Filter the page | Choose a reason in **All Reasons**, or type a job ID in the search box. |
| Sort the page | Choose **Newest First** or **Oldest First**. The label adds `(this page)` when the queue holds more than 25 entries. |
| Read a full error | Click the **Error** cell to expand it, view `processed by <worker>` when present, and copy the text. |
| Inspect a failed job | Click its **Job ID** to open the timeline, payload, and logs in [Job Inspector](/guide/job-inspector). |
| Export | Click **Export page CSV** for the visible, filtered, and sorted entries. |

Opening `/dlq` without `?queue=` selects the queue with the largest DLQ. The CSV holds `jobId`, `reason`, `error`, `enteredAt`, and `attempts`.

## What you see

| Card | Scope | Meaning |
| --- | --- | --- |
| **Total in DLQ** | All queues | Total across the broker. The badge reads **Healthy** at `0` and **Attention** above `0`. |
| **Top Reason** | Selected queue | Most frequent failure reason. Shows `Select a queue` until you choose one. |
| **Pending Retry** | Selected queue | Entries eligible for server-side auto-retry |
| **Failure Types** | Selected queue | Number of distinct failure reasons |

The **DLQ by queue** grid shows only queues that hold entries. The table lists 25 entries per page:

| Column | Content |
| --- | --- |
| **Job ID** | Link to `/job?id=`, with a copy button |
| **Name** | Job name, `default` if unset |
| **Reason** | Red badge, for example `max_attempts_exceeded` |
| **Error** | Error text. Click to expand or collapse it, and copy from the expanded row. |
| **Entered** | Relative time since the job entered the DLQ. Hover for the full timestamp. |
| Action | Disabled retry icon |

Job names are not unique, so treat the job ID as the stable key of a failure.

## API calls

| Action | Request |
| --- | --- |
| Total, tiles, dropdown counts | `GET /dashboard/queues`, every 10 s |
| Entries | `GET /queues/:q/dlq`, 25 per page, on the global refresh interval (`3000 ms` by default) |
| Per-queue cards | `GET /queues/:q/dlq/stats`, on the global refresh interval |

If `/dlq/stats` fails, the three per-queue cards show `Unavailable` or a dash. The table and **Total in DLQ** keep working.

## Limits

::: warning Retry and purge are disabled
The per-row retry, **Retry All**, **Purge All**, and the grid's **Retry all (N queues)** and **Purge all (N queues)** never send a request:
- A `GET` cannot lock a later retry `POST` against generation, state, or topology changes. If the job disappears and a new job reuses its custom ID, the retry mutates the wrong job.
- Deleting or purging entries without reverse-dependency checks can permanently strand cross-queue parent flows in `waiting-children`.
- `Queue.removeDlqJob()` takes only `(queue, jobId)`, which cannot prove that a custom ID was not reused. Removing a single entry is therefore not exposed either.
:::

- **Filters cover 25 rows.** The reason filter, job ID search, and sort act on the loaded page only. Use the pager for other pages, or `/failures` in [Search, Failures & History](/guide/native-operations) to group errors across queues.
- **The broker can still evict entries.** Server-side `maxEntries` and `maxAge` retention removes entries without any dashboard action. [Queue Control](/guide/queue-control) shows both fields read-only and leaves them out of saves.
- **CSV text cells are neutralized.** A cell that starts with `=`, `+`, `-`, or `@` (also after leading whitespace), or with a tab, CR, or LF, gets a `'` prefix against spreadsheet formula injection.

## Related

- [DLQ Control](/guide/dlq-control): the DLQ policy and read-only controls of one queue.
- [Job Inspector](/guide/job-inspector): payload, logs, and attempt timeline of a failed job.
- [Search, Failures & History](/guide/native-operations): recurring error signatures across queues and DLQs.
- [Known Issues](/known-issues): the atomic-safety limits behind the disabled actions.
