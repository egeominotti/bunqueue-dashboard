---
title: DLQ Control
description: Inspect, filter, and export the dead-lettered jobs of one Bunqueue queue, with retry and purge kept disabled for flow safety.
---

# DLQ Control

Inspect the dead-lettered jobs of one queue at a time. Open it to see why jobs failed, read each attempt, and export the rows as a spreadsheet-safe CSV file.

**Route:** `/dlq-control` · **Needs:** Bunqueue HTTP API

![DLQ Control screen with the dead-lettered jobs of one queue](../screenshots/dlq-control.png)

## What you can do

| Task | How |
| --- | --- |
| Pick a queue | Choose it in the queue picker. The view jumps back to page 1 of that queue's DLQ. |
| Read the failure history | Expand a row to see `processed by <worker>` (when recorded) and each attempt's error and timestamp (`attempts[]`). |
| Open the job | Click the job ID to open the [Job Inspector](/guide/job-inspector). |
| Filter rows | Pick a failure reason or type part of a job ID. Rows sort newest first by `enteredAt`. |
| Export | Click **Export** to download the rows on screen as CSV. |

The CSV holds `jobId`, `reason`, `error`, `attempts`, and `enteredAt`. Export runs in the browser and neutralizes spreadsheet formulas before RFC 4180 quoting:

- Text cells that begin with `=`, `+`, `-`, or `@` (also after leading whitespace), or that start with a tab, carriage return, or line feed (`\n`), get a `'` prefix.
- Numeric columns such as attempt counts stay numeric, with no prefix.

## What you see

A **Live** header sits above four stat cards, a filter toolbar, and a table of 25 entries per page.

| Element | Content |
| --- | --- |
| Stat cards | **Entries** (total, with the top failure reason), **Failure types**, **Pending retry**, and **Oldest entry** |
| Queue picker | Every discovered queue. A non-zero DLQ count shows in parentheses, for example `image-resize (3)`. |
| Reason filter and search | Filter the page by failure reason or by job ID substring. The reason list shows a count per reason. |
| **Name**, **Job ID** | Job routing name, and a job ID that links to the Job Inspector |
| **Reason**, **Error** | Dead-letter reason badge, for example `max_attempts_exceeded`, and the last error text |
| **Attempts**, **Entered** | Attempt count and relative entry time |

On load, the picker selects the first queue that has DLQ entries.

## API calls

| Action | Request |
| --- | --- |
| Queue list and picker counts | `GET /dashboard/queues`, every 30 s |
| Entries | `GET /queues/:q/dlq?limit=25&offset=...`, on the global refresh interval (`3000 ms` by default, floor `500 ms`) |
| Stat cards | `GET /queues/:q/dlq/stats`, together with the entries |

Polling stops while the tab is hidden and after an HTTP `401`. The entries response is flat: `{ ok, entries[], total }`. Each entry is `{ job, enteredAt, reason, error, attempts[] }`, and the job ID and attempt count live inside `job`.

## Limits

- **Retry is permanently disabled.** The per-row retry icon and **Retry all** show a policy tooltip. Between `GET /jobs/:id` and `POST /queues/:q/dlq/retry` a new job can reuse the job ID, and Bunqueue's retry endpoint has no atomic generation, state, or topology precondition.
- **Purge is permanently disabled.** **Purge** shows a policy tooltip, and removing a single DLQ entry is not offered. A queue-wide purge cannot check hidden reverse flow dependencies.
- **Filters are page-scoped.** When a queue holds more than 25 DLQ entries, the reason filter and search apply to the loaded page only.
- **Counts can briefly differ.** Picker counts and table pages poll on separate intervals, so they can disagree under active traffic.
- **A failed poll keeps the last page.** An offline banner with **Retry** appears and the last loaded page stays visible.

## Related

- [Dead Letter Queue](/guide/dlq): the cross-queue DLQ view with multi-queue filtering.
- [Job Inspector](/guide/job-inspector): payload, stack trace, and logs of any failed job.
- [Search, Failures & History](/guide/native-operations): failed jobs and DLQ entries grouped by error signature.
- [Classic Pages](/guide/classic): the legacy `/dlq-classic` reference.
