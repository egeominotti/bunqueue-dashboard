---
title: Live Logs
description: Stream real-time job lifecycle events over SSE, pause the list to inspect it, and filter by queue, status, or job ID.
---

# Live Logs

Watch real-time job activity across the broker or one queue in a single **Activity Logs** stream. Open it to follow what is happening now, pause to inspect, and jump into a queue or job.

**Route:** `/logs` · **Needs:** Bunqueue HTTP API · **Keys:** `/` search

![Logs screen with the live stream of job events](../screenshots/logs.png)

## What you can do

| Task | How |
| --- | --- |
| Choose the scope | Select **All Queues** or one discovered queue. The stream reconnects and the session counters reset. |
| Pause the list | Click **Following · Pause**. The table freezes while incoming events keep buffering. |
| Resume | Click **Resume**, which shows how many new events arrived while paused. |
| Filter by status | Click `all`, `waiting`, `active`, `completed`, or `failed`. |
| Search | Type part of a job ID or queue name. Matching ignores case. |
| Open a queue or job | Click a queue pill for `/queues/:name`, or a job ID for the [Job Inspector](/guide/job-inspector). |
| Copy a job ID | Click the copy button next to it. |

Changing a filter or the search returns the table to page 1.

## What you see

Six session-only stat cards count the events received since you opened `/logs` or last switched queues: **Total Events**, **Completed**, **Failed** (red above 0), **Waiting**, **Active**, and **Throughput** (events per second over a rolling 5 seconds).

Under the filter bar, the table shows 10 events per page:

| Column | Content |
| --- | --- |
| **Status** | Colored badge: `waiting`, `active`, `completed`, or `failed` |
| **Event** | Exact SSE event name, such as `job:pushed`, `job:completed`, or `job:failed`. Failed events add the error text inline. |
| **Queue** | Pill that links to `/queues/:name`, or a dash when the event has no queue |
| **Timestamp** | Relative time. Hover for the ISO-8601 timestamp. |
| **ID** | Job ID that links to `/job?id=`, with a copy button |

## API calls

| Action | Request |
| --- | --- |
| Stream all queues | `GET /events` (SSE) |
| Stream one queue | `GET /events/queues/:q` (SSE) |
| Queue dropdown | `GET /queues/summary`, every 30 s |

The stream is read with a fetch stream reader, not the browser `EventSource`, so bearer `Authorization` headers work reliably. After a drop it reconnects in 2 seconds, backing off up to 8 times that on repeated failures. On an HTTP `401` it stops retrying until the credentials change.

## Limits

- **A live stream, not a history.** Reloading, navigating away, or switching queues clears the buffer and resets every session counter. For retained state, use [Jobs Explorer](/guide/jobs) or [Metric history](/guide/native-operations).
- **250 events are kept.** The browser holds up to 250 `job:*` frames in a ring buffer. Filters and search cover only those, and older events cannot be searched or paged back to.
- **No job name column.** Bunqueue's SSE frames do not carry a job name. Open the job ID in the Job Inspector to see its name and payload.
- **No `r` refresh.** The screen streams continuously, so **Following · Pause** replaces the manual refresh of polled pages.
- **Updates are batched.** The table refreshes in batches about every 150 ms, and **Throughput** comes from an `O(1)` `RollingRateCounter` over a monotonic 5-second window. Both timers pause while the tab is hidden.
- **Read-only.** This screen never changes server state.

## Related

- [Overview](/guide/overview): the compact 8-event Recent Activity feed next to server health.
- [Job Inspector](/guide/job-inspector): name, payload, and logs of any streamed job ID.
- [Jobs Explorer](/guide/jobs): durable, server-paginated job state instead of transient SSE frames.
- [Webhooks](/guide/webhooks): server-side HTTP callbacks for job events when no browser tab is open.
