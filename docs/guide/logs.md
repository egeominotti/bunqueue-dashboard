---
title: Live Logs
description: Stream real-time job lifecycle events over SSE with pause and resume buffering, status and queue filters, and clickable deep-links.
---

# Live Logs

Watch real-time job activity across the broker or a single queue in one **Activity Logs** stream, with pause-to-inspect buffering and clickable links into queues and jobs.

**Route:** `/logs` (press `/` to focus the search input).

![Logs](../screenshots/logs.png)

## What you see

Six **session-only** stat cards count events received since you opened `/logs` (or last switched queues): **Total Events**, **Completed**, **Failed** (red when above 0), **Waiting**, **Active**, and **Throughput** (rolling 5-second events per second).

Below the filter bar, the table displays 10 events per page:

| Column | Content |
| --- | --- |
| **Status** | Colored badge (`waiting`, `active`, `completed`, `failed`) |
| **Event** | Exact SSE event name (such as `job:pushed`, `job:completed`, `job:failed`) plus inline error text on failed events |
| **Queue** | Clickable pill linking to `/queues/:name` (a dash if omitted) |
| **Timestamp** | Relative time (hover for ISO-8601 timestamp) |
| **ID** | Clickable Job ID linking to `/job?id=` with an inline **Copy** button |

## What you can do

- Select **All Queues** (`GET /events`) or a single discovered queue (`GET /events/queues/:q`). Changing the queue reconnects the stream and resets session counters.
- Click **Following · Pause** to freeze the visible table while incoming frames keep buffering in the background, then click **Resume** (showing the count of buffered new events) to return to live updates.
- Narrow the buffered list using the status buttons (`all`, `waiting`, `active`, `completed`, `failed`) and the clearable search box (case-insensitive substring match on Job ID or queue name). Changing filters resets to page 1.
- Click any queue pill or Job ID to jump straight to Queue Detail or [Job Inspector](/guide/job-inspector), or copy a Job ID with one click.

## Controls, options & behavior

- Opens `GET /events` or `GET /events/queues/:q` through a fetch stream reader rather than browser `EventSource` so bearer `Authorization` headers work reliably.
- Stores up to **250** `job:*` frames in a bounded ring buffer, computes throughput via an `O(1)` `RollingRateCounter` (monotonic 5-second window), and coalesces UI updates into demand-driven **~150 ms** batch flushes (pausing flush and rate timers while the browser tab is hidden).
- Reconnects automatically with a **2-second** backoff (scaling up to `8x` on repeated failures), and stops retrying immediately on **HTTP 401** until credentials change.
- Polls `GET /queues/summary` every `30 s` to keep the queue dropdown current without competing with the SSE feed.
- Press `/` to focus search. Unlike polled list pages where `r` triggers a manual fetch, Activity Logs streams continuously and uses **Following · Pause** to freeze or resume the list.

## Safety & limits

- Activity Logs is a live stream, not a historical log. Reloading, navigating away, or switching queues clears the 250-event buffer and resets every session counter. Use [Jobs Explorer](/guide/jobs) or [Metric history](/guide/native-operations) for retained state.
- Filters and search cover only the 250 events currently in the browser buffer; older events that rolled off cannot be searched or paged back to.
- There is no job-name column because Bunqueue's SSE frames do not carry a job name. Open the Job ID in [Job Inspector](/guide/job-inspector) to see its name and payload.
- This screen is read-only and never modifies server state.

## Related pages

- [Overview](/guide/overview): watch the compact 8-event Recent Activity feed alongside server health.
- [Job Inspector](/guide/job-inspector): open any streamed Job ID to read its name, payload, and logs.
- [Jobs Explorer](/guide/jobs): browse durable server-paginated job state rather than transient SSE frames.
- [Webhooks](/guide/webhooks): receive server-side HTTP callbacks for job events when no browser tab is open.
