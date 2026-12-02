---
title: Benchmark
description: Generate controlled producer and worker load against an isolated per-tab Bunqueue queue with live throughput crosshairs, ground-truth counts, and safe cleanup.
---

# Benchmark

Push controlled producer and simulated-worker load at your Bunqueue broker, watch live throughput and push latency, verify server-side queue counts, and clean up the dedicated queue afterward.

**Route:** `/benchmark`

![Benchmark](../screenshots/benchmark.png)

## What you see

The **Configuration** card sits on the left. On the right are the live phase header, progress bars, eight stat cards, and the **Throughput** chart. Below appear **Summary**, **Server queue**, and **Run history**.

- **Run phase header:** moves through `Ready`, `Preflight…`, `Producing…` / `Running…`, `Draining…`, `Stopping…`, and `Result` (or `Error`), with live `ETA` while active.
- **Live stat cards:** **Pushed**, **Completed**, **Push/sec**, **Done/sec**, **Elapsed**, **Active workers**, **Data**, and **Errors** (red when above zero).
- **Throughput chart:** plots `Push/sec` (cyan) against `Done/sec` (green) from a 200 ms sampler, with **interactive pointer hover crosshairs** and tabular value readouts.
- **Server queue card:** polls the server directly every 1 s (`Waiting`, `Active`, `Completed`, `Failed`, `Delayed`) independently of browser-side metrics.

## What you can do

### Choose a preset or tune parameters

| Preset | Mode | Workload |
| --- | --- | --- |
| **Smoke** | `count` | 200 jobs for a quick sanity check. |
| **Standard** | `count` | 5,000 jobs for a balanced run. |
| **Stress** | `count` | 50,000 jobs for sustained high volume. |
| **Soak** | `duration` | 30 seconds of continuous timed load. |

Adjust producers, workers (`0` for enqueue-only), batch sizes, payload size, simulated processing time (`processMs`), **Durable** (fsync), and **Remove on complete**.

### Run, stop, export, and clean

1. Click **Run benchmark** and confirm the prompt naming the dedicated queue and target server URL.
2. Preflight checks broker reachability and confirms the dedicated queue has zero jobs across all states before enqueueing.
3. Click **Stop** anytime to settle in-flight work cleanly and generate a partial **Summary**.
4. In **Run history** (retains the last 12 runs in memory), use **Copy**, **Export JSON**, or **Clear**.
5. Click **Clean queue** afterward to remove cleanable benchmark jobs from your session's dedicated queue.

## Controls, options & behavior

- **Dedicated per-tab queue:** each browser tab gets a read-only, cryptographically random queue name (with an RFC 4122 UUID v4 fallback on plain-HTTP origins) so load tests never touch production queues.
- **Exact run-ID tracking and foreign-job protection:** every generated job ID is tracked in `ownJobIds` (preserved across transient mid-run heartbeat failures). If an external producer writes to the same queue, foreign jobs are returned via `POST /jobs/:id/move-to-wait` and the run stops instead of acknowledging foreign work.
- **PostgreSQL lease-token forwarding:** simulated workers capture lease/owner tokens returned by `pull-batch` and forward them on `heartbeat-batch`, `ack-batch`, and retry calls so PostgreSQL multi-broker leases stay valid.
- **Send-latency summary:** `avg`, `p50`, `p95`, `p99`, and `max` measure push-batch send latency from the browser, not worker execution time.

::: details Endpoints and sampling
- Preflight: `GET /dashboard` and `GET /queues/:q/counts`.
- Load loop: `POST /queues/:q/jobs/bulk` (producers), `POST /queues/:q/jobs/pull-batch`, `POST /jobs/heartbeat-batch`, and `POST /jobs/ack-batch` (workers); foreign jobs return via `POST /jobs/:id/move-to-wait`.
- Ground truth and chart: **Server queue** polls `GET /queues/:q/counts` every 1 s (no SSE); a 200 ms client sampler feeds `AreaChart`.
- Cleanup: `POST /queues/:q/clean` across cleanable states, followed by a fresh `counts` check.
:::

## Safety & limits

::: warning Benchmarks generate real load
Stress and Soak runs write real jobs to the broker (and fsync disk when **Durable** is checked). Run against a staging or disposable server, and use **Remove on complete** or **Clean queue** afterward.
:::

- **Empty-queue preflight:** runs refuse to start if the dedicated queue holds any job in any state.
- **Session-owned cleanup only:** **Clean queue** refuses any queue not owned by the current browser tab, asks for confirmation, and cannot delete `active` jobs (those return after stall timeout).
- **64 MiB batch ceiling:** `batch * payload` and the encoded JSON batch envelope are capped at 64 MiB UTF-8 before the run starts.
- **Volatile history:** Run history keeps 12 entries in memory and clears on page reload. Export JSON first if you need to keep results.
- **Browser-bound throughput:** Push/sec and Done/sec reflect local browser, CPU, and network capacity as well as the broker. Treat **Server queue** as ground truth.

## Related pages

- [Metrics](/guide/metrics): server-side throughput and push/pull/ack latency percentiles
- [Diagnostics](/guide/diagnostics): memory RSS, GC, and live connections during load tests
- [Server Control](/guide/server): disk footprint and process logs while benchmarking
- [Known Issues](/known-issues): browser and network benchmark limits
