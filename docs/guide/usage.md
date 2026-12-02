---
title: Usage
description: Read-only snapshot of retained job counts, error rate, uptime, process memory, and disk health on the connected Bunqueue server.
---

# Usage

Check retained job totals, ready backlog, error rate, memory footprint, uptime, and disk health for the active Bunqueue server on one read-only screen.

**Route:** `/usage`

![Usage](../screenshots/usage.png)

## What you see

A **Live** badge sits in the header above six summary cards and two detail cards (**Runtime** and **Storage**).

### Summary cards

| Card | Value shown |
| --- | --- |
| **Completed** | Retained completed jobs reported by `/dashboard` (green). |
| **Failed** | Current failed jobs summed across `/queues/summary` (turns red above zero). |
| **Ready backlog** | Sum of `waiting` and `prioritized` jobs across `/queues/summary` (amber). |
| **Active** | Jobs currently running on workers (blue). |
| **Error Rate** | Share of finished jobs (`completed + failed`) that failed. Green at or below 5%, red above 5%, or a dash when no jobs have finished. |
| **Uptime** | Process uptime formatted from `/dashboard`'s millisecond counter. Shows a dash just after startup or when missing. |

### Runtime and Storage cards

| Card | Details |
| --- | --- |
| **Runtime** | Process-session counters since restart (**Jobs pushed**, **Jobs pulled**), **Heap used** and **RSS** (converted from MB to formatted bytes), and registered **Cron jobs**. |
| **Storage** | Shows **Healthy** ("Disk writes are being accepted.") or red **Disk full, writes suspended**, including the server error message and relative start time (`since`) when reported. |

## What you can do

This page is strictly read-only. Use it to spot rising failure rates, growing backlogs, memory pressure, or a full disk, then switch to [DLQ Control](/guide/dlq-control), [Queue Control](/guide/queue-control), or [Diagnostics](/guide/diagnostics) to investigate. If a poll fails, click **Retry** in the banner to trigger an immediate refresh.

## Controls, options & behavior

- **Separate counter lifetimes:** **Completed**, **Failed**, and **Ready backlog** reflect retained queue state (which retention and cleanup can reduce). **Jobs pushed** and **Jobs pulled** reset to zero whenever the broker restarts.
- **Locale formatting:** large numbers format with your browser locale's thousands separator.

::: details Endpoints and polling
- Polls `GET /dashboard`, `GET /storage`, and `GET /queues/summary` in parallel on the global interval from [Settings](/guide/settings) (default 3,000 ms, floor 500 ms).
- No SSE stream is used. Change detection skips re-renders when polled payloads are unchanged.
- Polling pauses automatically while the browser tab is hidden and pauses on HTTP 401 until credentials change or you trigger a manual retry.
- `/dashboard` returns `uptime` in milliseconds (floored to minutes before display) and memory values in MB.
:::

## Safety & limits

- **Honest failure states:** an initial load failure displays an error state rather than fake zeroes. After a successful read, a later refresh failure keeps the last valid snapshot on screen and marks it stale with an offline banner.
- **Strict storage check:** if `GET /storage` omits the boolean `diskFull` flag, the poll fails instead of reporting disk storage as healthy.
- **Scope:** throughput charts, latency percentiles, and per-worker tables live on [Metrics](/guide/metrics) and [Workers](/guide/workers).

## Related pages

- [Diagnostics](/guide/diagnostics): detailed health probes, connections, memory GC, and CLI commands
- [Metrics](/guide/metrics): rolling 60-second throughput charts and latency percentiles
- [Server Control](/guide/server): disk and WAL breakdown alongside live process logs
- [Classic Pages](/guide/classic): legacy `/usage-classic` comparison
