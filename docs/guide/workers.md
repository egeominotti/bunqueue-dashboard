---
title: Workers
description: Monitor registered Bunqueue workers with full host, PID, concurrency slot, current job, and uptime telemetry, plus guarded stale-record cleanup.
---

# Workers

Monitor every consumer registered with your Bunqueue broker, inspect host, PID, concurrency capacity, active job, and uptime telemetry, and remove stale registry records after confirming the process has stopped.

**Route:** `/workers` (press `/` to focus search and `r` to refresh).

![Workers](../screenshots/workers.png)

## What you see

Six fleet-wide summary cards sit above a searchable, paginated table showing 100 workers per page:

| Summary card | Meaning |
| --- | --- |
| **Total** | All registrations (`healthy + quarantined`) |
| **Active** | Workers heartbeating within the active window |
| **Stale** | Workers whose heartbeat stopped arriving (amber when above 0) |
| **Concurrency Slots** | Sum of `concurrency` slots across active workers (`stats.concurrencySlots`) |
| **Active Jobs** | Jobs currently running across all registered workers |
| **Quarantined** | Malformed broker registrations isolated above the table (red when above 0) |

Each row renders full Bunqueue worker telemetry:

| Column | Content |
| --- | --- |
| **Worker** | Worker name plus full worker ID with an inline **Copy** button |
| **Host / PID** | Reported `hostname` and OS `pid` |
| **Queues** | Clickable queue pills linking to `/queues/:name` (a dash if none) |
| **Status** | Green `active` or amber `stale` pill |
| **Slots** | Configured worker `concurrency` |
| **Current Job** | Clickable `currentJob` link to `/job?id=` (a dash when idle) |
| **Active** | In-flight jobs on this worker |
| **Processed** | Lifetime completed jobs |
| **Failed** | Lifetime failed jobs (sortable) |
| **Uptime** | Formatted worker `uptime` |
| **Last Seen** | Relative time since last heartbeat (sortable; hover for full timestamp) |
| **Actions** | Guarded trash icon, enabled **only** for `stale` workers with `0` active jobs |

## What you can do

- Filter the complete worker registry with the clearable search input across worker name, ID, queue, hostname, and status before pagination.
- Click the **Failed** or **Last Seen** column headers to sort descending or ascending across the full registry.
- Click any queue pill to open `/queues/:name`, or click **Current Job** to inspect the running job in [Job Inspector](/guide/job-inspector).
- Click the trash icon on a `stale` row reporting `0` active jobs and confirm to call `DELETE /workers/:id`.

## Controls, options & behavior

- Polls `GET /workers` on the global refresh interval (default `3000 ms`), pausing when the browser tab is hidden or on HTTP 401. Guarded cleanup calls `DELETE /workers/:id`.
- Shows 100 workers per page. The six summary cards always count the entire registry regardless of active search or pagination.
- Press `/` to focus search and `r` to refresh immediately.
- Malformed broker records with invalid identity, counters, or status are quarantined in an alert banner above the table (up to 20 diagnostic entries) so healthy workers remain visible and actionable.

## Safety & limits

::: warning Registry cleanup does not stop the OS process
`DELETE /workers/:id` deletes only the broker's heartbeat registration record. In Bunqueue, a still-running worker does **not** automatically re-register after its record is removed. Always stop and verify the consumer process outside the dashboard before cleaning up a stale row.
:::

- Cleanup is disabled for every `active` worker, any `stale` worker reporting active jobs (`activeJobs > 0`), and every **Quarantined** record.
- Workers register themselves from your consumer processes; they cannot be started or edited from this screen.
- Avoid `/workers-classic`, which is a legacy read-only view without full telemetry or cleanup controls.

## Related pages

- [Queues](/guide/queues): view active workers subscribed to a specific queue inside `/queues/:name`.
- [Job Inspector](/guide/job-inspector): inspect the `currentJob` a worker is executing.
- [Metrics](/guide/metrics): compare worker concurrency slots with live throughput and backlog depth.
- [Known Issues](/known-issues): classic route differences and verified limits.
