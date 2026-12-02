---
title: Diagnostics
description: Inspect live Bunqueue health, TCP/WS/SSE connections, orchestrator probes, memory GC, heap stats, Prometheus scrape URL, and CLI diagnostic commands.
---

# Diagnostics

Verify whether your Bunqueue server is healthy, ready for traffic, writing to disk, and within memory bounds, and run on-demand Ping, GC, and heap object checks.

**Route:** `/diagnostics`

![Diagnostics](../screenshots/diagnostics.png)

## What you see

Diagnostics polls seven broker endpoints in parallel and stores each result or error separately so a partial failure never obscures working metrics.

| Section | What it reports |
| --- | --- |
| **Status row** | **Status** (`healthy`, `degraded`, or `Unavailable`), **Version** (reported by `/health`), **Uptime**, and **Disk** (`Healthy`, `Degraded`, `Full`, or `Unavailable`). |
| **Connectivity** | Live **TCP clients** (`health.connections.tcp`), **WebSocket clients**, **SSE clients**, and **Storage error** (`none` when healthy), plus the **Ping** button. |
| **Memory** | **Heap used**, **Heap total**, and **RSS** in formatted bytes, plus **Compact (GC)**. |
| **Orchestrator probes** | Separate live statuses for `/healthz`, `/live`, and `/ready` (degraded `/ready` payloads missing `storage` are handled cleanly instead of showing healthy). |
| **JSON metrics** | Current `GET /metrics` pushed, pulled, completed, and failed counters. |
| **CLI diagnostics** | Copyable Bunqueue host/container diagnostic commands: `bunqueue doctor --json` and `bunqueue healthcheck`. |
| **Heap statistics** | On-demand `bun:jsc` object counts (`Objects`, `Protected`, `Global`) and top object types. |
| **Prometheus & Totals** | Copyable Prometheus text scrape URL and process-session **Totals since restart** (`GET /stats`). |

## What you can do

- Click **Ping** in the Connectivity card to measure round-trip time from your browser via `GET /ping`. The latest result (`Ping · 12 ms` or `Ping · unreachable`) remains on the button until you click again.
- Click **Compact (GC)** to trigger garbage collection on the broker and display reclaimed RSS (or confirm none was reclaimed).
- Click **Load** (or **Refresh**) in **Heap statistics** to list internal object counts and top object types when tracking memory growth.
- Copy the Prometheus scrape URL, or copy `bunqueue doctor --json` (config, TLS, storage, and runtime report) and `bunqueue healthcheck` (container HTTP probe) to run on the broker host.

::: tip An SSE client count of `1` is expected
The dashboard's live activity stream holds one SSE connection while open, so `1` under **SSE clients** is normal behavior.
:::

## Controls, options & behavior

::: details Endpoints and independent failure retention
- Polls seven endpoints together on the global interval from [Settings](/guide/settings) (default 3,000 ms; pauses when hidden or on HTTP 401): `GET /health`, `/storage`, `/stats`, `/healthz`, `/live`, `/ready`, and `/metrics`.
- Every probe is captured independently. If `/storage` or `/ready` fails, unaffected cards keep updating while banners name the failing probes. Missing disk or readiness data is never labeled healthy.
- Manual actions invoke `GET /ping`, `POST /gc`, and `GET /heap-stats` on demand only.
- Use **Monitoring setup** (`/monitoring`) to export full Prometheus scrape configs and alert templates.
:::

## Safety & limits

- **GC pauses:** both **Compact (GC)** and **Heap statistics** force garbage collection in the Bunqueue server process, which can add a short pause on busy hosts.
- **Browser-side Ping:** Ping measures full browser-to-broker round-trip latency (including network, reverse proxies, and TLS), not internal broker processing time.
- **Prometheus auth:** when `METRICS_AUTH=true` is set on Bunqueue, Prometheus must pass a valid `AUTH_TOKENS` bearer token.

## Related pages

- [Server Control](/guide/server): process lifecycle, TLS reload, and live logs
- [Usage](/guide/usage): read-only cumulative totals and storage status
- [Metrics](/guide/metrics): rolling 60-second throughput charts and latency percentiles
- [Search, Failures & History](/guide/native-operations): Prometheus scrape config and alert rules (`/monitoring`)
