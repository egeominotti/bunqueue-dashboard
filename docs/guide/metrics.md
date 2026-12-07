---
title: Metrics
description: Watch live 60-second throughput, queue depth trends, operation latency percentiles, and per-queue counts on one read-only screen.
---

# Metrics

Track live broker performance: rolling throughput, backlog depth trend, TCP operation latency, and per-queue job counts. Open it to see whether workers keep up with incoming work.

**Route:** `/metrics` · **Needs:** Bunqueue HTTP API

![Metrics screen with live throughput, queue depth, and latency](../screenshots/metrics.png)

## What you can do

| Task | How |
| --- | --- |
| Read exact chart values | Hover or drag across **Live Throughput** or **Queue Depth**. A vertical crosshair highlights the points, and a readout shows the sample offset and each series value. |
| Judge the backlog | Read the trend label on **Queue Depth**: `draining`, `steady`, or `accumulating`. |
| Open a queue | Click its name in **Per-Queue Metrics** to open `/queues/:name`. |
| See retained history | Click **Metric history** in the header to open `/metrics/history`. |
| Page through queues | Use the pager under **Per-Queue Metrics**. |
| Recover from a failed poll | Click **Retry** on the queue metrics offline banner. The live telemetry feed reconnects on its own. |

A large backlog labeled `draining` (green) means workers are catching up. A smaller backlog labeled `accumulating` (red) means incoming work outpaces consumers.

On `/queues/:name`, job and worker IDs have copy buttons, and **Metric history** opens `/metrics/history?queue=<name>` with the queue filled in.

## What you see

| Panel | Content |
| --- | --- |
| KPI cards | **Total Completed** (abbreviated, like `5.8K`), **Total Failed**, **Push/sec**, and **Pull/sec** |
| **Live Throughput** | Jobs per second over a rolling 60-second window (`Pushed`, `Completed`, `Failed`), with live legend values |
| **Queue Depth** | Total non-terminal backlog: `waiting + prioritized + active + delayed + waiting-children`, with the trend label |
| **Error Rate** | Failed share of processed jobs, red above 5%, next to the success rate |
| **Server Overview** | Standard waiting, processing, delayed, and dead-letter counts, pushed and pulled totals since restart, and uptime |
| **Operation Latency** | TCP round-trip time in milliseconds (`Avg`, `p50`, `p95`, `p99`) for `push`, `pull`, and `ack`. A `p99` above 100 ms turns red. |
| **Per-Queue Metrics** | 15 queues per page, each with a status pill and `Waiting`, `Prioritized`, `Active`, `Completed`, and `Failed` counts |

## API calls

| Action | Request |
| --- | --- |
| KPI cards, both charts, **Error Rate**, **Server Overview**, **Operation Latency** | `GET /dashboard` and `GET /stats`, sampled every 1 s |
| **Per-Queue Metrics** and recorded failed totals | `GET /queues/summary`, on the global refresh interval (`3000 ms` by default) |

## Limits

- **Observe-only.** This screen has no mutating controls.
- **Charts do not persist.** Both 60-second charts start empty when you open `/metrics`. For broker-retained `1h`, `24h`, and `7d` minute buckets, use `/metrics/history`.
- **A hidden tab freezes the charts.** Sampling stops while the tab is hidden and nothing is backfilled. It resumes at once when you return, and a gap longer than 4 seconds restarts the window from empty.
- **Live needs both feeds.** The header **Live** dot lights up only when both the 1-second sampler and `GET /queues/summary` have data and no active error. Each feed shows its own offline banner.
- **Latency is TCP round trip.** **Operation Latency** measures broker TCP round-trip time for `push`, `pull`, and `ack` commands, not queue wait time or job execution time.
- **Total Completed is compact.** It is formatted like `5.8K` or `3.4M`. For exact integer counts, open [Overview](/guide/overview) or [Queues](/guide/queues).

## Related

- [Search, Failures & History](/guide/native-operations): retained `1h`, `24h`, and `7d` queue buckets at `/metrics/history?queue=`, and Prometheus rules at `/monitoring`.
- [Queues](/guide/queues): per-queue backlog chart, active workers, and priority buckets on `/queues/:name`.
- [Alerts](/guide/alerts): browser-local threshold rules for P99 latency, counts, and error rate.
- [Known Issues](/known-issues): platform notes and classic-page differences.
