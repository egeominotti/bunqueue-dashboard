---
title: Benchmark
description: Generate controlled producer and worker load on a dedicated per-tab queue, compare it with server-side counts, and clean up afterward.
---

# Benchmark

Push controlled producer and simulated-worker load at your Bunqueue broker and watch throughput and push latency live. The load runs on a dedicated queue that only your browser tab owns.

**Route:** `/benchmark` · **Needs:** Bunqueue HTTP API

![Benchmark screen with load settings and live results](../screenshots/benchmark.png)

## What you can do

| Task | How |
| --- | --- |
| Start from a preset | Click **Smoke**, **Standard**, **Stress**, or **Soak**. |
| Tune the load | Edit the fields in the **Configuration** card. |
| Run | Click **Run benchmark** and confirm. The prompt names the dedicated queue and the target server URL. |
| Stop early | Click **Stop**. In-flight work settles and you get a partial **Summary**. |
| Keep the results | In **Run history**, click **Copy** or **Export JSON**. **Clear** empties the list. |
| Clean up | Click **Clean queue** and confirm to remove the cleanable jobs from your dedicated queue. |

| Preset | Mode | Workload |
| --- | --- | --- |
| **Smoke** | `count` | 200 jobs, a quick sanity check |
| **Standard** | `count` | 5,000 jobs, a balanced run |
| **Stress** | `count` | 50,000 jobs, sustained high volume |
| **Soak** | `duration` | 30 seconds of continuous timed load |

| Field | Range |
| --- | --- |
| **Total jobs**, **Duration (s)** | Up to 1,000,000 jobs in `count` mode, or up to 600 s in `duration` mode |
| **Producers**, **Workers** | Up to 64 parallel loops each. `0` workers enqueues only. |
| **Push batch**, **Pull batch** | Up to 5,000 jobs per push request and 1,000 per pull |
| **Payload** | Up to 65,536 bytes per job |
| **Process (ms)** | Simulated processing time per pull (`processMs`), up to 60,000 ms |
| **Durable (fsync each job)**, **Remove on complete** | Options applied to every generated job |

## What you see

| Area | Content |
| --- | --- |
| **Configuration** | The read-only **Dedicated queue** name, **Mode**, and the load fields |
| Phase header | `Ready`, `Checking server…`, `Producing…` or `Running…`, `Draining…`, `Stopping…`, then `Result` or `Error`. A live `ETA` shows while a run is active. |
| Progress and stat cards | Progress bars, then **Pushed**, **Completed**, **Push/sec**, **Done/sec**, **Elapsed**, **Active workers**, **Data**, and **Errors** (red above zero) |
| **Throughput** | `Push/sec` (cyan) against `Done/sec` (green), sampled every 200 ms. Hover for a crosshair and exact values. |
| **Summary** | Totals, average rates, and push latency for the finished or stopped run |
| **Server queue** | `Waiting`, `Active`, `Completed`, `Failed`, and `Delayed`, read from the server and independent of browser metrics |
| **Run history** | The last 12 runs |

## API calls

| Action | Request |
| --- | --- |
| Preflight | `GET /dashboard`, then `GET /queues/:q/counts` |
| Producers | `POST /queues/:q/jobs/bulk` |
| Simulated workers | `POST /queues/:q/jobs/pull-batch`, `POST /jobs/heartbeat-batch`, `POST /jobs/ack-batch` |
| Return foreign jobs | `POST /jobs/:id/move-to-wait` |
| **Server queue** | `GET /queues/:q/counts`, every 1 s |
| **Clean queue** | `POST /queues/:q/clean` for each cleanable state, then a fresh `GET /queues/:q/counts` |

There is no SSE stream. A 200 ms sampler in the browser feeds the chart.

## Limits

::: warning Benchmarks generate real load
Stress and Soak runs write real jobs to the broker, and fsync to disk when **Durable** is on. Run against a staging or disposable server, and use **Remove on complete** or **Clean queue** afterward.
:::

- **One dedicated queue per tab.** Each browser tab gets a read-only, cryptographically random queue name, so a load test never touches a production queue. On plain-HTTP origins it falls back to an RFC 4122 UUID v4 built from `crypto.getRandomValues`.
- **The queue must be empty.** Preflight checks that the broker is reachable, and refuses to start if the dedicated queue holds any job in any state.
- **Foreign jobs stop the run.** Every generated job ID is tracked in `ownJobIds`, also across transient heartbeat failures. If another producer writes to the queue, its jobs go back to waiting and the run stops instead of acknowledging them.
- **Lease tokens are forwarded.** Simulated workers pass the lease and owner tokens from `pull-batch` to `heartbeat-batch`, `ack-batch`, and retry calls, so PostgreSQL multi-broker leases stay valid.
- **Cleanup is session-owned.** **Clean queue** refuses any queue the current tab does not own. It cannot delete `active` jobs, which return after the stall timeout.
- **64 MiB batch ceiling.** `batch * payload` and the encoded JSON batch envelope are capped at 64 MiB UTF-8, checked before the run starts.
- **History is volatile.** **Run history** keeps 12 entries in memory and clears on page reload. Export JSON first if you need the results.
- **Throughput is browser-bound.** **Push/sec** and **Done/sec** reflect your browser, CPU, and network as well as the broker. Treat **Server queue** as ground truth.
- **Latency means send latency.** `avg`, `p50`, `p95`, `p99`, and `max` measure push-batch send time from the browser, not worker execution time.

## Related

- [Metrics](/guide/metrics): server-side throughput and push, pull, and ack latency percentiles.
- [Diagnostics](/guide/diagnostics): RSS, GC, and live connections during a load test.
- [Server Control](/guide/server): disk footprint and process logs while you benchmark.
- [Known Issues](/known-issues): browser and network limits of the benchmark.
