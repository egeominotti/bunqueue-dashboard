---
title: Metrics
description: Watch live 60-second throughput, queue depth trends, operation latency percentiles, and per-queue counts with interactive chart crosshairs.
---

# Metrics

Track live broker performance in a read-only dashboard: rolling throughput, backlog depth trends, TCP operation latency, and per-queue job counts.

**Route:** `/metrics` (click **Metric history** in the header to open broker-retained minute buckets at `/metrics/history`).

![Metrics](../screenshots/metrics.png)

## What you see

Four KPI cards (**Total Completed** abbreviated like `5.8K`, **Total Failed**, **Push/sec**, and **Pull/sec**) sit above two rolling 60-second charts, health panels, latency percentiles, and a paginated queue table:

| Panel | What it shows |
| --- | --- |
| **Live Throughput** (`AreaChart`) | Jobs per second over a rolling 60-second window (`Pushed`, `Completed`, `Failed`) with live legend values |
| **Queue Depth** (`AreaChart`) | Total non-terminal backlog (`waiting + prioritized + active + delayed + waiting-children`) with a live `draining`, `steady`, or `accumulating` trend label |
| **Error Rate** | Failed share of processed jobs (red above 5%) alongside success rate |
| **Server Overview** | Standard waiting, processing, delayed, dead-letter, pushed and pulled totals since restart, and uptime |
| **Operation Latency** | TCP round-trip time in milliseconds (`Avg`, `p50`, `p95`, `p99`) for `push`, `pull`, and `ack` (`p99` above 100 ms highlights amber) |
| **Per-Queue Metrics** | 15 queues per page with status pill and `Waiting`, `Prioritized`, `Active`, `Completed`, and `Failed` counts |

::: tip Read the Queue Depth trend label
A large backlog labeled `draining` (green) means workers are catching up. A smaller backlog labeled `accumulating` (red) means incoming work is outpacing consumers.
:::

## What you can do

- Hover or drag your pointer across **Live Throughput** or **Queue Depth** to display a vertical crosshair, highlighted data points, and a floating tabular readout showing the sample offset and exact per-series values.
- Click any queue name in **Per-Queue Metrics** to open `/queues/:name` (where job and worker IDs offer inline copy buttons and the **Metric history** link opens `/metrics/history?queue=<name>` pre-filled for that queue), or click **Metric history** in the header.
- Page through **Per-Queue Metrics** (15 rows per page), and click **Retry** on an offline banner if a poll fails.

## Controls, options & behavior

- A **1-second sampler** polls `GET /dashboard` for the KPI cards, both 60-second charts, Error Rate, Server Overview, and Operation Latency.
- `GET /queues/summary` polls on the global refresh interval (default `3000 ms`) for **Per-Queue Metrics** and recorded failed totals.
- The header **Live** dot lights up only when **both** `GET /dashboard` and `GET /queues/summary` have data with no active error. Each feed surfaces its own offline banner independently.
- When the browser tab is hidden, the 60-second chart window freezes without backfilling. Switching back resumes appending samples immediately.

## Safety & limits

- This screen is observe-only and exposes no mutating controls.
- Both 60-second charts start empty when you open `/metrics` and do not persist history. Use `/metrics/history` for broker-retained `1h`, `24h`, and `7d` minute buckets.
- Operation Latency measures broker TCP round-trip time for `push`, `pull`, and `ack` commands, not queue wait time or job execution time.
- **Total Completed** uses compact formatting (`5.8K`, `3.4M`). Check [Overview](/guide/overview) or [Queues](/guide/queues) for exact integer counts.

## Related pages

- [Search, Failures & History](/guide/native-operations): inspect retained `1h`, `24h`, and `7d` queue buckets (`/metrics/history?queue=`) and export Prometheus rules (`/monitoring`).
- [Queues](/guide/queues): open `/queues/:name` for per-queue backlog sparklines, active workers, and priority buckets.
- [Alerts](/guide/alerts): set browser-local P99 latency, count, and error-rate threshold rules.
- [Known Issues](/known-issues): platform notes and classic-page differences.
