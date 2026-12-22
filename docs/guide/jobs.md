---
title: Jobs Explorer
description: Browse the jobs of one queue by state, promote delayed jobs, and export the list to CSV.
---

# Jobs Explorer

Browse, filter, and export the jobs of one queue with server-side pagination. **Promote** is the only job mutation on this screen.

**Route:** `/jobs` (accepts `?queue=...&status=...&sort=oldest`) · **Needs:** Bunqueue HTTP API · **Keys:** `/` focus filter, `r` refresh

![Jobs screen with the job list of one queue](../screenshots/jobs.png)

## What you can do

| Task | How |
| --- | --- |
| Pick a queue | Choose it in the queue dropdown. The queue badge above the table links to `/queues/:name`. |
| Filter by state | Choose **All states** or one of `waiting`, `prioritized`, `active`, `delayed`, `waiting-children`, `paused`, `completed`, `failed`. |
| Sort the list | Choose **Newest first** (`asc=false`, the default) or **Oldest first** (`asc=true`). Selecting **Oldest first** writes `?sort=oldest` to the URL. |
| Find a job on the page | Type a job ID or name in the search box. It filters the 25 visible rows only. |
| Inspect a job | Click its **Job ID** or the eye icon to open [Job Inspector](/guide/job-inspector). |
| Promote delayed jobs | Click the play icon on a `delayed` row. Or check several rows and click **Promote selected**. |
| Add a job to this queue | Click **Add job** in the header. |
| Export the visible rows | Click **Export page CSV**. |
| Export every match | Click **Export all matching CSV**. It scans all pages for the selected queue, state, and ID or name filter. |

Both exports write the columns `id`, `name`, `queue`, `state`, `priority`, `attempts`, `maxAttempts`, `createdAt`, `durationMs`.

## What you see

Eight stat cards total every queue on the broker, so they do not match the selected queue: **Total**, **Waiting**, **Prioritized**, **Active**, **Flow-blocked** (`waiting-children`), **Completed**, **Failed**, and **Error Rate** (red above 5%). On mobile you see **Total**, **Active**, and **Failed**, plus a **Show all 8 statistics** toggle.

The table shows 25 jobs per page:

| Column | Content |
| --- | --- |
| Checkbox | Selects a row. The header checkbox selects the page and shows an indeterminate state. |
| **Job ID** | Link to `/job?id=`, with a copy button (not on phones) |
| **Status** | Badge for the current state |
| **Name** | Job name, `default` if unset |
| **Priority** | **HIGH** at 10 or more, **MEDIUM** from 1 to 9, **LOW** below 1 |
| **Created** | Local time the job was enqueued |
| **Duration** | Run time once the job has started and completed, otherwise a dash |
| **Actions** | Inspect icon, plus **Promote** on `delayed` rows only |

## API calls

| Action | Request |
| --- | --- |
| List jobs | `GET /queues/:q/jobs/list?states=...&limit=25&offset=...&asc=false` (`asc=true` when sorted oldest first), on the global refresh interval (`3000 ms` by default) |
| Stat cards | `GET /stats`, every 10 s |
| Queue dropdown and failed totals | `GET /queues/summary`, every 30 s |
| Promote | `POST /jobs/:id/promote`, once per job |
| Full export | The same `jobs/list` request with the active `asc` direction, in pages of 100 |

## Limits

::: warning Cancel, DLQ retry, and completed-job requeue are never exposed
- **Cancel** (`DELETE /jobs/:id`) cannot inspect reverse flow dependencies. Deleting a job can permanently strand a parent in `waiting-children`.
- **DLQ retry** has no atomic generation, state, or topology precondition. It can mutate a different job recreated under the same ID.
- **`retryCompleted`** does not rebuild dependency registration or the original flow order.
:::

- **The search box covers 25 rows.** It filters the loaded page in the browser. Use `/search` in [Search, Failures & History](/guide/native-operations) for cross-queue scans.
- **Next can open an empty page.** The API returns no `total`, so **Next** stays enabled whenever a full 25-row page arrives.
- **Selection clears on context change.** Changing queue, status, page, or broker clears checked rows, so a bulk promote cannot hit stale rows.
- **Full export stops at 10,000 scanned jobs.** Offset pagination is not an atomic snapshot. Above the cap, or on a duplicate ID caused by queue movement, the export fails and downloads nothing.
- **CSV text cells are neutralized.** A cell that starts with `=`, `+`, `-`, or `@` (also after leading whitespace), or with a tab, CR, or LF, gets a `'` prefix against spreadsheet formula injection. Numbers and booleans stay unprefixed.

## Related

- [Job Inspector](/guide/job-inspector): look up one job by ID or custom ID and read its payload, logs, and timeline.
- [Search, Failures & History](/guide/native-operations): scan across queues and profiles, and save filter views.
- [Add Job](/guide/add-job): enqueue a job with priority, delay, deduplication, and backoff options.
- [Dead Letter Queue](/guide/dlq): triage jobs that exhausted their retries.
