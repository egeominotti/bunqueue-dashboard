---
title: Jobs Explorer
description: Browse server-paginated jobs across all 8 states, export bounded CSVs, and promote delayed jobs safely.
---

# Jobs Explorer

Browse, filter, inspect, and export jobs for a single queue with server-side pagination. **Promote** is the only enabled job-lifecycle mutation; unsafe transitions fail closed.

**Route:** `/jobs` (press `/` to focus the page filter and `r` to refresh).

![Jobs Explorer](../screenshots/jobs.png)

## What you see

Eight server-wide stat cards appear at the top (collapsed to Total, Active, and Failed on mobile with a toggle for all 8): **Total**, **Waiting**, **Prioritized**, **Active**, **Flow-blocked** (`waiting-children`), **Completed**, **Failed**, and **Error Rate** (red above 5%).

::: info Stat cards are server-wide
The top summary cards total every queue on the connected broker, so they will not match the counts of the single queue selected below.
:::

Below the toolbar, the table shows 25 jobs per page:

| Column | Content |
| --- | --- |
| **Checkbox** | Row and page-header selection (supports indeterminate state) |
| **Job ID** | Clickable link to `/job?id=` with an inline **Copy** button |
| **Name** | Job routing name (`default` if unset) |
| **Status** | Colored badge for the job's current state |
| **Priority** | **HIGH**, **MEDIUM**, or **LOW** bucket |
| **Created** | Local timestamp when enqueued |
| **Duration** | Execution duration once started and completed (shown as a dash otherwise) |
| **Actions** | **Inspect** icon, plus **Promote** on `delayed` rows only |

The selected queue badge above the table links directly to `/queues/:name`.

## What you can do

- Choose any queue from the dropdown (or arrive via `?queue=...&status=...`) and filter by **All** or any of the **8 states**: `waiting`, `prioritized`, `active`, `delayed`, `waiting-children`, `paused`, `completed`, and `failed`.
- Type into the clearable search input to filter the 25 visible rows by Job ID or job name.
- Click any Job ID (or the eye icon) to open [Job Inspector](/guide/job-inspector), or click **Add job** in the header to enqueue into the selected queue.
- Promote a single `delayed` job with its play icon, or check multiple rows and click **Promote selected** (`POST /jobs/:id/promote`).
- Click **Export page CSV** to download the filtered rows currently shown, or **Export all matching CSV** to scan across pages for the selected queue, state, and ID/name filter.

## Controls, options & behavior

| Capability | Behavior |
| --- | --- |
| **Job list API** | `GET /queues/:q/jobs/list?states=...&limit=25&offset=...` on the global refresh interval (default `3000 ms`) |
| **Supporting polls** | `GET /stats` every `10 s` (stat cards) and `GET /queues/summary` every `30 s` (queue dropdown and failed totals) |
| **Pagination** | 25 rows per page; because the API returns no `total`, **Next** stays enabled whenever a full 25-row page arrives |
| **Selection reset** | Changing queue, status, page, or broker clears row selection so bulk actions cannot hit stale rows |
| **Shortcuts** | `/` focuses the ID/name search input and `r` refreshes immediately |
| **CSV hardening** | Text cells starting with `=`, `+`, `-`, `@` (including after leading whitespace) or leading tab/CR/LF are prefixed with `'` to neutralize spreadsheet formula injection; numbers and booleans remain unprefixed |

## Safety & limits

::: warning Cancel, DLQ retry, and completed-job requeue fail closed
The dashboard never exposes `DELETE /jobs/:id` (Cancel), DLQ retry, or `retryCompleted`:
- Cancel cannot inspect reverse flow dependencies, so deleting a job can permanently strand a parent in `waiting-children`.
- DLQ retry has no atomic generation, state, or topology precondition and can mutate a different job recreated under the same ID.
- `retryCompleted` does not rebuild dependency registration or original flow order.
:::

- The table filter searches only the 25 rows currently displayed. Use [Global Search](/guide/native-operations) (`/search`) for cross-queue scans or [Job Inspector](/guide/job-inspector) for direct ID lookup.
- Full CSV export caps at **10,000 scanned jobs**. Live offset pagination is not an atomic snapshot; if a scan exceeds 10,000 jobs or encounters a duplicate ID due to concurrent queue movement, the export fails closed instead of downloading a partial or corrupt file.

## Related pages

- [Job Inspector](/guide/job-inspector): look up a single job by ID or custom ID and inspect payloads, logs, and timelines.
- [Search, Failures & History](/guide/native-operations): run bounded cross-profile scans and save local filter views.
- [Add Job](/guide/add-job): enqueue a job with priority, delay, deduplication, and backoff options.
- [Dead Letter Queue](/guide/dlq): triage jobs that exhausted all retry attempts.
