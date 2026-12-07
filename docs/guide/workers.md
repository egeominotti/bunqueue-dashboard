---
title: Workers
description: Monitor every registered Bunqueue worker with host, PID, concurrency, current job, and uptime, and remove stale registry records safely.
---

# Workers

Monitor every consumer registered with your Bunqueue broker: host, PID, concurrency, current job, and uptime. Open it to find stale workers and remove their registry records once the process has stopped.

**Route:** `/workers` · **Needs:** Bunqueue HTTP API · **Keys:** `/` search, `r` refresh

![Workers screen with each worker, its queues, and its current job](../screenshots/workers.png)

## What you can do

| Task | How |
| --- | --- |
| Find a worker | Type in the search box. It matches worker name, ID, queue, hostname, and status across the whole registry. |
| Sort | Click the **Failed** or **Last Seen** header. It toggles descending and ascending across the whole registry. |
| Open a queue | Click a queue pill to open `/queues/:name`. |
| Inspect the running job | Click **Current Job** to open the [Job Inspector](/guide/job-inspector). |
| Remove a stale record | Click the trash icon on a `stale` row with `0` active jobs, then confirm. |

## What you see

Six summary cards sit above a table of 100 workers per page. The cards always count the entire registry, whatever the search or page.

| Card | Meaning |
| --- | --- |
| **Total** | All registrations, healthy plus quarantined |
| **Active** | Workers heartbeating within the active window |
| **Stale** | Workers whose heartbeat stopped arriving (amber above 0) |
| **Concurrency Slots** | Sum of `concurrency` across active workers (`stats.concurrencySlots`) |
| **Active Jobs** | Jobs running now across all registered workers |
| **Quarantined** | Malformed broker registrations, isolated above the table (red above 0) |

| Column | Content |
| --- | --- |
| **Worker** | Worker name and full worker ID, with a copy button |
| **Host / PID** | Reported `hostname` and OS `pid` |
| **Queues** | Queue pills that link to `/queues/:name`, or a dash |
| **Status** | Green `active` or amber `stale` |
| **Slots** | Configured worker `concurrency` |
| **Current Job** | `currentJob`, linked to `/job?id=`, or a dash when idle |
| **Active** | In-flight jobs on this worker |
| **Processed**, **Failed** | Lifetime completed and failed jobs. **Failed** is sortable. |
| **Uptime** | Formatted worker `uptime` |
| **Last Seen** | Relative time since the last heartbeat, sortable. Hover for the full timestamp. |
| **Actions** | Trash icon, enabled only for a `stale` worker with `0` active jobs |

## API calls

| Action | Request |
| --- | --- |
| List workers | `GET /workers`, on the global refresh interval (`3000 ms` by default) |
| Remove a stale record | `DELETE /workers/:id` |

Polling stops while the tab is hidden and after an HTTP `401`.

## Limits

::: warning Registry cleanup does not stop the OS process
`DELETE /workers/:id` deletes only the broker's heartbeat registration record. A worker that is still running does not register again on its own. Stop the consumer process and verify it outside the dashboard before you remove a stale row.
:::

- **Cleanup is guarded.** It is disabled for every `active` worker, for any `stale` worker with `activeJobs > 0`, and for every **Quarantined** record. Only a stale, idle record is safe to remove.
- **Malformed records are quarantined.** A record with an invalid identity, counter, or status moves to an alert banner above the table, with up to 20 diagnostic entries. Healthy workers stay visible and actionable.
- **Workers register themselves.** They come from your consumer processes. You cannot start or edit a worker from this screen.
- **Avoid `/workers-classic`.** It is a legacy read-only view without full telemetry or cleanup controls.

## Related

- [Queues](/guide/queues): the workers subscribed to one queue, on `/queues/:name`.
- [Job Inspector](/guide/job-inspector): the `currentJob` a worker is executing.
- [Metrics](/guide/metrics): worker concurrency slots against live throughput and backlog depth.
- [Known Issues](/known-issues): classic route differences and verified limits.
