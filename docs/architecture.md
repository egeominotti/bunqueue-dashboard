---
title: Architecture
description: Understand how the dashboard is built, from the React app and its two API clients to the control agent, polling, SSE, and server-side governance.
---

# Architecture

This reference maps the parts of the dashboard, how data moves between them, and where each safety rule is enforced.

## System overview

The dashboard is a React single-page app paired with an optional local Bun control agent.

```mermaid
flowchart LR
  subgraph SPA["Browser SPA (:5273)"]
    Poll["usePolledData<br/>(interval poll)"]
    SSE["useActivityStream<br/>(SSE stream)"]
    Tick["useThroughputSeries<br/>(1s sampler)"]
    Act["Page actions<br/>(pause / add / promote)"]
  end

  subgraph Server["Bunqueue Server (:6790)"]
    HTTP["HTTP API (/api)"]
    Events["SSE (/events)"]
  end

  Agent["Control Agent (:6800)<br/>(loopback, CORS/Host/token)"]
  Proc["Bunqueue Process"]

  Poll -->|"GET summaries / snapshots"| HTTP
  Tick -->|"GET /dashboard (1s)"| HTTP
  SSE <-->|"stream job events"| Events
  Act -->|"POST / PUT / DELETE, refetch"| HTTP
  Act -.->|"start / stop / restart / reload-tls"| Agent
  Act -.->|"Flow / Workflow / Queue SDK / S3 / SQLite"| Agent
  Agent -->|"TCP client (TLS-capable)"| Proc
  Agent -->|"spawn / signal"| Proc
  Proc --- HTTP
  Proc --- Events
```

- A connection profile pairs one Bunqueue server (`:6790`) with its node-local control agent (`:6800`).
- A Fleet deployment repeats that pair per broker, up to 32 named profiles.
- `/fleet` probes every configured server and agent concurrently. Every other route targets the one active profile.
- Brokers that report the same credential-free PostgreSQL target (`host:port/database`) and namespace form one shared queue topology. Their control agents stay distinct.

## Feature slices

Operational capabilities live in `src/features/<capability>/` as ports and adapters, so React components never import a transport client directly.

| Folder | Holds |
| --- | --- |
| `domain/` | Pure state, traversal, validation, and selection rules |
| `application/` | Repository ports and use-case orchestration |
| `infrastructure/` | Bunqueue HTTP and agent adapters, payload validation |
| `ui/` | Views and scoped interaction state |

| Layout | Slices |
| --- | --- |
| All four folders | `workflows` (Workflow Engine), `flows` (Job Flow), `backups` (S3 Backup), `relay` (Relay inspector) |
| Three folders | `queue-operations` (Queue SDK, no `domain/`), `audit` (Audit log, no `application/`) |
| Flat modules | `discovery` (Global Search and Failures), `fleet`, `metric-history`, `monitoring` |

- Unit tests inject fake repository ports into UI views and fake runtime ports into agent routes.
- End-to-end suites run the same adapters against disposable Bunqueue processes.
- Non-idempotent commands acquire a synchronous lease (`useServerActionGuard`, `useControlActionGuard`).
- Reads carry a connection and dependency generation, so a late response never crosses a profile, queue, workflow, or form switch.

### Agent lifecycle gate

The control agent runs one lifecycle gate (`AgentLifecycleGate`) across its local and bridged handlers.

1. A handler parses and validates bounded input before it acquires a lifecycle lease.
2. Inside the gate, it rechecks the managed process state and generation atomically. Only then does it touch the Workflow `Engine`, a TCP bridge, or the SQLite database.
3. `stop`, `restart`, and `shutdown` abort in-flight waits and backups, then close the persistent Workflow `Engine` inside the same gate.

A slow request cannot reopen resources after the managed child exits.

## Router and shell

- `src/App.tsx` lazy-loads routes through `retryableLazy`. `OverviewPro`, `AppLayout`, and `NotFound` load eagerly.
- One `AppLayout` shell renders `Sidebar`, `Topbar`, and a scrollable `<main>` that holds `<Outlet/>`.
- An app-wide `ErrorBoundary` and a per-page one (reset on `location.key`) wrap the shell, with a single `<Suspense fallback={<PageSkeleton />}>`.

Page families coexist under the additive convention.

| Family | Directory | API client | Routes |
| --- | --- | --- | --- |
| Pro | `src/pages/control/*` | `lib/bq.ts` | `/`, `/queues`, `/jobs`, `/dlq`, `/cron`, `/metrics`, `/workers`, `/logs`, `/usage`, `/s3`, and all Control and Workflow routes |
| Native operations | `src/features/*` | `lib/bq.ts` and agent adapters | `/search`, `/failures`, `/metrics/history`, `/monitoring` |
| Multi-node and shared | `src/pages/Fleet.tsx`, `Settings.tsx`, `Alerts.tsx` | Captured probes and local stores | `/fleet`, `/settings`, `/alerts` |
| Classic | `src/pages/*` | `lib/api.ts` | Off-nav `*-classic` paths, not extended |

`LogsPro` mixes transports: it reads `bq.queuesSummary()` for its queue filter and streams frames through `useActivityStream` (`lib/sse.ts`), which connects straight to the `/events` endpoint of the active profile. [Pages & Routes](/pages#route-table) lists the client of every route.

## Data flow {#data-flow}

### Polling (`usePolledData`)

`usePolledData(fetcher, deps, { intervalMs })` drives every polled view.

| Situation | Behavior |
| --- | --- |
| First fetch | Always runs at once, even in a tab opened in the background. Pages never stall on `Loading…`. |
| Next ticks | Scheduled only after the previous request settles, so fetches never overlap. |
| Hidden tab | Timers stop while `document.hidden` is true. A fetch runs as soon as the tab is visible again. |
| HTTP `401` | Polling pauses until the credentials or the target change, or `refetch()` is called. |
| Identity change | Synchronously hides stale state, aborts the active `AbortController`, and discards late responses. |
| Refresh failure | The last valid snapshot stays visible under an amber `OfflineBanner`. |
| Unchanged data | An identical serialized JSON response skips the React re-render. |

Connection identity is `[activeProfileId, baseUrl, agentBaseUrl, token, agentToken]` plus the caller's `deps`.

### Live SSE (`useActivityStream`)

`useActivityStream(queue?)` connects to `/events` or `/events/queues/:q` with a fetch-based reader (`src/lib/sse.ts`). `fetch` replaces native `EventSource` so the request can carry `Authorization: Bearer` and reject any response that is not `text/event-stream`.

| Mechanism | Detail |
| --- | --- |
| Buffer | Bounded ring of 250 events, plus cumulative status counters |
| Rate | O(1) `RollingRateCounter`: 5-second window in 100 ms circular `Uint32Array` buckets, driven by monotonic `performance.now()` |
| Batching | Job frames flush on a demand-driven 150 ms timer. The rate updates on a 1 s interval that stops when idle. |
| Hidden tab | Both timers pause |
| Connected state | Any delivered frame marks the stream connected |
| Reconnect | Clean closes and network drops reconnect with bounded backoff (`2s × 1..8`) |
| HTTP `401` | Reconnecting stops until `AuthGate` updates the token |

### Throughput sampler (`useThroughputSeries`)

`useThroughputSeries(windowSize = 60)` samples once per second, independent of `connectionStore.refreshMs`.

- An in-flight-guarded poller calls `bq.overview()`. It pauses in a hidden tab after its first sample.
- Each sample appends `push`, `complete`, `fail`, and backlog `depth` points for `MetricsPro`.
- `depthTrend()` returns the slope of the backlog.

### Writes and job action gating

- Every write runs behind a synchronous lease, accepts only a strict `{ ok: true }` response, and calls `refetch()`.
- High-impact mutations ask for confirmation: process Stop and Restart, Webhook deletion, Cron deletion, and stale worker registry removal.
- `JobInspector` and `JobsPro` read one policy: `shared/flowOperationPolicy.ts::actionGates(state)`, re-exported by `src/lib/jobActions.ts`.

| Gate | Actions |
| --- | --- |
| Enabled where safe | Promote (`delayed`), Priority and Delay (`waiting`, `delayed`, `prioritized`), Data edit (runnable non-Flow jobs), Progress with optional message (`active`), Wait for completion (non-terminal jobs) |
| Always fail-closed | Cancel, Discard, Active Retry, DLQ Retry, DLQ Remove, DLQ Purge, Completed-job Requeue, Drain, Clean, Obliterate |
| Restricted | DLQ retention: `maxAge` and `maxEntries` are read-only and left out of saves. Auto-retry can only be disabled. |

Session-owned Benchmark cleanup is the only caller of Clean. [API Mapping](/api-mapping#job-action-gating) has the exact state matrix, and [Known Issues](/known-issues) states the reason for each gate.

## Governance

### Read-only mode and audit trail

`shared/governancePolicy.ts` decides which requests change state (`isMutatingRequest`) and how each one reads in the audit log (`describeAuditAction`). The same policy runs in three places.

| Where | Enforcement |
| --- | --- |
| Server | `agent/governance/*` wraps the agent handler and the all-in-one `/api/*` proxy. With `DASHBOARD_READ_ONLY`, a change gets `403 { readOnly: true }` before it reaches Bunqueue or the agent. |
| Browser | `src/lib/governance.ts` reads the `bunqueue-dashboard-read-only` meta tag that the server injects, or learns the mode from the first `403 { readOnly: true }`, per base URL. |
| Docker | `docker/Caddyfile.proxy` applies the same method rule on its `/api/*` and `/brokers/*` proxies and logs each change as JSON. |

- The server always records changes in `AuditTrail`: a bounded memory window and an optional JSON Lines file.
- In the browser, `confirmAction()` replaces `window.confirm` for state-changing actions and refuses up front in read-only mode.
- The `bq` transport fails changes locally in read-only mode, before any request leaves.

### Server-managed brokers and operations endpoints

| Module | Role |
| --- | --- |
| `scripts/serveBrokers.ts` | Parses `DASHBOARD_BROKERS`. |
| `scripts/serveUpstream.ts` | Gates and proxies `/api/*` and `/brokers/<id>/*`: origin check, `BUNQUEUE_TOKEN`, failed-token lockout, governance. A managed broker behaves exactly like `/api`. |
| `scripts/serveOps.ts` | Answers `/-/healthz`, `/-/readyz`, `/-/metrics` (Prometheus text from `scripts/serveMetrics.ts`), and `/-/config`. The `/-/` prefix never collides with a dashboard route. |
| `agent/governance/authLimiter.ts` | Counts wrong tokens per client address and answers `429` during a lockout, before any token comparison. |
| `serverConnectionPolicy.ts` (in `src/components/dashboard/stores/`) | Reads `/-/config` at startup and adds the managed brokers as `managed` connection profiles. |

- The agent and the dashboard server share one `AuthLimiter` instance through `Governance`.
- When the server restricts connections (CSP `connect-src 'self'`), the profile editor refuses cross-origin profile URLs.

[Configuration](/configuration) documents each endpoint and setting, and [Audit & Read-only](/guide/audit) covers the operator view.

## API clients

| Client | Files | Used by | Strict `{ ok: false }` handling |
| --- | --- | --- | --- |
| `bq` | `src/lib/bq.ts`, `src/lib/bqTypes.ts` | All Pro pages, native features, control agent UI | Throws `BqError` on non-2xx and on HTTP `200` `{ ok: false }` |
| `api` | `src/lib/api.ts`, `src/lib/types.ts` | Classic (`*-classic`) pages | Same enforcement |

- `bq` opts out with `strict: false` for `health()` and `ready()` (both accept HTTP `503`), `storage()`, and `waitForJob()`.
- `api` opts out for its health, readiness, and storage reads.
- New work always uses `bq` or a feature-slice adapter backed by `bq`.

## Control agent security boundary

The control agent spawns OS processes, reads local SQLite files, and bridges TCP SDK calls. It binds `127.0.0.1` only and enforces five defenses: locked CORS (never `*`), an Origin allowlist, a Host allowlist (the DNS-rebinding defense), constant-time `AGENT_TOKEN` verification, and managed-target pinning with streaming body caps.

In all-in-one deployments, the `/api/*` reverse proxy has its own gate, `BUNQUEUE_TOKEN`, separate from `AGENT_TOKEN`. [Control Agent](/agent#security) has the full threat model and the proxy rules.

## Theming

| Topic | Implementation |
| --- | --- |
| Tokens | Tailwind CSS with semantic custom properties (`--bg`, `--surface`, `--surface-2`, `--line`, `--fg`, `--muted`, `--faint`, `--accent`) and WCAG AA status colors, mapped through `@theme inline` |
| Themes | `cyber` (default), `dark` (calm graphite), and `light` share one token set on `<html data-theme>`. A custom `light:` Tailwind variant holds light-only overrides. |
| Contrast test | `test/theme-variants.test.tsx` checks that every theme defines the same tokens and that text and status colors clear WCAG AA on every surface |
| First paint | An inline script in `index.html` and `themeStore.initTheme()` apply the saved theme before React mounts, so the wrong theme never flashes |
| Fonts | Inter and JetBrains Mono variable fonts ship through Fontsource |
| Font roles | Inter carries prose, labels, and navigation. JetBrains Mono carries tables, inputs, code, JSON, logs, and the terminal chrome (quick-view keybar, status footer, brand). |
| Numerals | `.tnum` tabular numerals on counters, durations, and charts |
| Scale | The root size is the browser's own text size (`16px` by default) and every size is `rem`-based, so the interface follows that setting. The smallest text is `0.75rem` |
