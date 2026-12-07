---
title: Usage
description: Check retained job counts, error rate, uptime, process memory, and disk health of the connected Bunqueue server on one read-only screen.
---

# Usage

Check retained job totals, ready backlog, error rate, memory footprint, uptime, and disk health of the active Bunqueue server. Open it to spot a rising failure rate, a growing backlog, memory pressure, or a full disk.

**Route:** `/usage` · **Needs:** Bunqueue HTTP API

![Usage screen with job totals, uptime, memory, and disk health](../screenshots/usage.png)

## What you can do

This screen is strictly read-only.

| Task | How |
| --- | --- |
| Investigate failures | Go to [DLQ Control](/guide/dlq-control). |
| Investigate a backlog | Go to [Queue Control](/guide/queue-control). |
| Investigate memory or disk | Go to [Diagnostics](/guide/diagnostics). |
| Recover from a failed poll | Click **Retry** in the banner for an immediate refresh. |

## What you see

A **Live** badge sits in the header, above six summary cards and the **Runtime** and **Storage** cards.

| Card | Value |
| --- | --- |
| **Completed** | Retained completed jobs reported by `/dashboard` (green) |
| **Failed** | Current failed jobs, summed across `/queues/summary` (red above zero) |
| **Ready backlog** | Sum of `waiting` and `prioritized` jobs across `/queues/summary` (amber) |
| **Active** | Jobs running on workers now (blue) |
| **Error Rate** | Share of finished jobs (`completed + failed`) that failed. Green up to 5%, red above, a dash when no job has finished. |
| **Uptime** | Process uptime from the millisecond counter of `/dashboard`. A dash when the counter is `0` or missing. |

| Card | Details |
| --- | --- |
| **Runtime** | **Jobs pushed** and **Jobs pulled** since restart, **Heap used** and **RSS** (converted from MB to formatted bytes), and registered **Cron jobs** |
| **Storage** | **Healthy** ("Disk writes are being accepted.") or a red **Disk full, writes suspended**, with the server error message and the relative start time (`since`) when reported |

Large numbers use the thousands separator of your browser locale.

## API calls

| Action | Request |
| --- | --- |
| All cards | `GET /dashboard`, `GET /storage`, and `GET /queues/summary`, in parallel on the global refresh interval from [Settings](/guide/settings) (`3000 ms` by default, floor `500 ms`) |

- No SSE stream is used. An unchanged payload skips the re-render.
- Polling stops while the tab is hidden, and after an HTTP `401` until the credentials change or you retry manually.
- `/dashboard` returns `uptime` in milliseconds, floored to minutes before display, and memory in MB.

## Limits

- **Two counter lifetimes.** **Completed**, **Failed**, and **Ready backlog** reflect retained queue state, which retention and cleanup can reduce. **Jobs pushed** and **Jobs pulled** reset to zero whenever the broker restarts.
- **No fake zeroes.** If the first load fails, the screen shows an error state. If a later refresh fails, the last valid snapshot stays on screen, marked stale by an offline banner.
- **Strict storage check.** If `GET /storage` omits the boolean `diskFull` flag, the poll fails instead of reporting the disk as healthy.
- **Totals only.** Throughput charts and latency percentiles are on [Metrics](/guide/metrics). Per-worker tables are on [Workers](/guide/workers).

## Related

- [Diagnostics](/guide/diagnostics): health probes, connections, memory GC, and CLI commands.
- [Metrics](/guide/metrics): rolling 60-second throughput charts and latency percentiles.
- [Server Control](/guide/server): disk and WAL breakdown next to live process logs.
- [Classic Pages](/guide/classic): the legacy `/usage-classic` page, for comparison.
