---
title: Diagnostics
description: Check Bunqueue health, connections, orchestrator probes, memory, and disk state, and run Ping, GC, and heap checks on demand.
---

# Diagnostics

Check whether your Bunqueue server is healthy, ready for traffic, writing to disk, and within memory bounds. Open it when a server misbehaves or before you wire up monitoring.

**Route:** `/diagnostics` · **Needs:** Bunqueue HTTP API

![Diagnostics screen with health, memory, and probe cards](../screenshots/diagnostics.png)

## What you can do

| Task | How |
| --- | --- |
| Measure round-trip time | Click **Ping** in the **Connectivity** card. The button keeps the result, such as `Ping · 12 ms` or `Ping · unreachable`, until you click again. |
| Reclaim memory | Click **Compact (GC)** in the **Memory** card. It reports the RSS reclaimed, or that none was. |
| Track memory growth | Click **Load**, later **Refresh**, in **Heap statistics** to list object counts and top object types. |
| Set up scraping | Copy the scrape URL from the **Prometheus** card. |
| Diagnose on the host | Copy a command from **CLI diagnostics** and run it on the broker host or inside its container. |

`bunqueue doctor --json` reports config, TLS, storage, and runtime health. `bunqueue healthcheck` is the container HTTP probe.

## What you see

| Section | What it reports |
| --- | --- |
| Status row | **Status** (`healthy`, `degraded`, or `Unavailable`), **Version** from `/health`, **Uptime**, and **Disk** (`Healthy`, `Degraded`, `Full`, or `Unavailable`) |
| **Connectivity** | **TCP clients** (`health.connections.tcp`), **WebSocket clients**, **SSE clients**, and **Storage error** (`none` when healthy) |
| **Memory** | **Heap used**, **Heap total**, and **RSS**, in formatted bytes |
| **Orchestrator probes** | A separate live status for `/healthz`, `/live`, and `/ready` |
| **JSON metrics** | Pushed, pulled, completed, and failed counters from `GET /metrics` |
| **CLI diagnostics** | Copyable commands: `bunqueue doctor --json`, `bunqueue doctor --deep --json`, `bunqueue healthcheck`, and `bunqueue top --nodes` |
| **Heap statistics** | On demand: `bun:jsc` object counts (**Objects**, **Protected**, **Global**) and top object types |
| **Prometheus** | The copyable text scrape URL |
| **Totals since restart** | Process-session counters from `GET /stats` |

## API calls

| Action | Request |
| --- | --- |
| Live panels | `GET /health`, `/storage`, `/stats`, `/healthz`, `/live`, `/ready`, and `/metrics`, in parallel on the global refresh interval (`3000 ms` by default) |
| **Ping** | `GET /ping`, on click only |
| **Compact (GC)** | `POST /gc`, on click only |
| **Heap statistics** | `GET /heapstats`, on click only |

Polling stops while the tab is hidden and after an HTTP `401`. Change the interval in [Settings](/guide/settings).

## Limits

- **Each probe fails on its own.** The seven results are stored separately, so one failure never hides working metrics. A failed `/health`, `/storage`, or `/stats` shows a named banner, and the other probes report the failure in their own card.
- **Missing data is never labeled healthy.** Without disk data, **Disk** shows `Unavailable`. A degraded `/ready` payload with no `storage` field shows `Not ready`.
- **GC pauses the server.** **Compact (GC)** and **Heap statistics** both force a garbage collection in the Bunqueue server process, which can add a short pause on a busy host.
- **Ping is measured in the browser.** It covers the full round trip, including network, reverse proxies, and TLS, not the broker's internal processing time.
- **An SSE client count of `1` is expected.** The dashboard's live activity stream holds one SSE connection while it is open.
- **Prometheus may need a token.** When Bunqueue runs with `METRICS_AUTH=true`, the scraper must send a valid `AUTH_TOKENS` bearer token.
- **Scrape configs are generated elsewhere.** Use **Monitoring setup** (`/monitoring`) to export full Prometheus scrape configs and alert templates.

## Related

- [Server Control](/guide/server): process lifecycle, TLS reload, and live logs.
- [Usage](/guide/usage): read-only cumulative totals and storage status.
- [Metrics](/guide/metrics): rolling 60-second throughput charts and latency percentiles.
- [Search, Failures & History](/guide/native-operations): Prometheus scrape config and alert rules at `/monitoring`.
