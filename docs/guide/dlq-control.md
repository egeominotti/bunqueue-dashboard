---
title: DLQ Control
description: Inspect, filter, and export dead-lettered jobs for a single Bunqueue queue under the fail-closed retry and purge policy.
---

# DLQ Control

Inspect dead-lettered jobs for one queue at a time: view failure reason counts, expand attempt history, filter the current page, and download spreadsheet-safe CSV files.

**Route:** `/dlq-control`

![DLQ Control](../screenshots/dlq-control.png)

## What you see

A **Live** header sits above summary stat cards (total DLQ entries, top failure reason, and reason breakdown), a filter toolbar, and a paginated table showing 25 entries per page.

| Element | What it shows |
| --- | --- |
| **Queue picker** | All discovered queues, with non-zero DLQ counts in parentheses (for example `image-resize (3)`). Automatically selects the first queue with DLQ entries on load. |
| **Reason filter & Search** | Page-scoped filters by failure reason and job ID substring. |
| **Name & Job ID** | Job routing name and clickable job ID linking to [Job Inspector](/guide/job-inspector). |
| **Reason & Error** | Dead-letter reason badge (for example `max_attempts_exceeded`) and last error text. |
| **Attempts & Entered** | Attempt count and relative entry time. Expand any row to read individual failure records (`attempts[]`). |

## What you can do

- Pick any queue from the dropdown to jump back to page 1 of its DLQ.
- Expand a row to inspect per-attempt errors and timestamps, or click the job ID to open [Job Inspector](/guide/job-inspector).
- Filter visible rows by failure reason or job ID (sorted newest-first by `enteredAt`).
- Click **Export** to download the currently displayed rows (`jobId`, `reason`, `error`, `attempts`, `enteredAt`) as a CSV file.

## Controls, options & behavior

### Hardened CSV export

Export runs in the browser and neutralizes spreadsheet formula payloads before RFC 4180 quoting:

- Text cells beginning with `=`, `+`, `-`, `@` (including after leading whitespace) or starting with a tab, carriage return, or line feed (`\n`) are prefixed with `'`.
- Numeric columns (such as attempt counts) remain numeric without a prefix.

::: details Endpoints and payload shape
- Queue list: `GET /dashboard/queues` polled every 30 s (populates dropdown counts).
- Entries and stats: `GET /queues/:q/dlq?limit=25&offset=...` polled on the global interval (default 3 s, floor 500 ms; pauses when hidden or on HTTP 401).
- Response body is flat (`{ ok, entries[], total }`) with nested entries (`{ job, enteredAt, reason, error, attempts[] }`); job ID and attempt counts live inside `job`.
- Dropdown counts and table pages poll on separate intervals, so counts can briefly differ during active traffic.
:::

## Safety & limits

::: warning Retry and purge controls stay permanently disabled
**Retry one**, **Retry all**, and **Purge** are shown disabled with policy tooltips, and individual DLQ removal is not exposed. Between `GET /jobs/:id` and `POST /queues/:q/dlq/retry`, a job ID can be reused by a new job because Bunqueue's retry endpoint has no atomic generation, state, or topology precondition. Queue-wide purge cannot check hidden reverse flow dependencies.
:::

- **Page-scoped filters:** when a queue has more than 25 DLQ entries, reason and search filters apply to the loaded page only.
- **Offline continuity:** if polling fails, an offline banner with **Retry** appears while keeping the last loaded page visible.

## Related pages

- [Dead Letter Queue](/guide/dlq): cross-queue DLQ view with multi-queue filtering
- [Job Inspector](/guide/job-inspector): inspect payload, stack trace, and logs for any failed job
- [Search, Failures & History](/guide/native-operations): group failed jobs and DLQ entries by error signature
- [Classic Pages](/guide/classic): legacy `/dlq-classic` reference
