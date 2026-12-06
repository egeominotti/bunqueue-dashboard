---
title: Architecture
description: "How the bunqueue dashboard fits together: hexagonal feature slices, React SPA data flow, polling and SSE transport, dual API clients, and the local control agent."
---

# Architecture

The bunqueue dashboard (targeting **Bunqueue** on **Bun**) is a React single-page application paired with an optional local Bun control agent. Each connection profile pairs one Bunqueue server (`:6790`) with its node-local control agent (`:6800`).

A Fleet deployment repeats that pair per broker across up to 32 named profiles. `/fleet` probes every configured server and agent concurrently, while every other route targets one atomic active profile. Brokers reporting the same credential-free PostgreSQL target (`host:port/database`) and namespace are grouped into a single shared queue topology while keeping their control agents distinct.

## System overview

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

## Feature-slice architecture

Operational capabilities use a hexagonal (ports-and-adapters) layout instead of importing transport clients directly inside React components:

```text
src/features/<capability>/
├── domain/          # Pure state, traversal, validation, and selection rules
├── application/     # Repository ports and use-case orchestration
├── infrastructure/  # Bunqueue HTTP / agent adapters and payload validation
└── ui/              # Views and scoped interaction state
```

Workflow, Job Flow, Queue SDK, S3 Backup, Fleet, Global Search and Failures (`discovery`), Metric History, and Monitoring Setup all follow this boundary. Unit tests inject fake repository ports into UI views and fake runtime ports into agent routes. End-to-end suites run the same adapters against disposable Bunqueue processes.

Non-idempotent commands acquire synchronous leases (`useServerActionGuard` and `useControlActionGuard`). Reads carry a connection and dependency generation so late responses never cross a profile, queue, workflow, or form switch.

### Shared agent lifecycle gate

The control agent enforces one coordinated lifecycle gate (`AgentLifecycleGate`) across its local and bridged handlers:

- Handlers parse and validate bounded inputs before acquiring a lifecycle lease.
- Inside the gate, each handler rechecks the managed process state and generation atomically before touching the Workflow `Engine`, TCP bridges, or SQLite database.
- `stop`, `restart`, and `shutdown` abort in-flight waits and backups, then close the persistent Workflow `Engine` inside the same gate. A slow request cannot reopen resources after the managed child exits.

## Router, shell & page families

`src/App.tsx` lazy-loads routes through `retryableLazy` (keeping `OverviewPro`, `AppLayout`, and `NotFound` eager) inside one `AppLayout` shell (`Sidebar`, `Topbar`, and a scrollable `<main>` `<Outlet/>`). Both an app-wide and a per-page `ErrorBoundary` (resetting on `location.key`) wrap the shell alongside a single `<Suspense fallback={<PageSkeleton />}>`.

Page families coexist under the repository's additive convention:

| Family | Directory | API client | Routing |
| --- | --- | --- | --- |
| **Pro** | `src/pages/control/*` | `lib/bq.ts` | Plain operational paths (`/`, `/queues`, `/jobs`, `/dlq`, `/cron`, `/metrics`, `/workers`, `/logs`, `/usage`, `/s3`, plus all Control and Workflow routes) |
| **Native operations** | `src/features/*` | `lib/bq.ts` / agent adapters | `/search`, `/failures`, `/metrics/history`, `/monitoring` |
| **Multi-node / Shared** | `src/pages/Fleet.tsx`, `Settings.tsx`, `Alerts.tsx` | Captured probes / `api` / local stores | `/fleet`, `/settings`, `/alerts` |
| **Classic** | `src/pages/*` | `lib/api.ts` | Retained off-nav at `*-classic` suffixes (not actively extended) |

::: info Mixed-client note
`LogsPro` queries `bq.queues()` for its queue filter dropdown while streaming live frames through `useActivityStream` (`lib/sse.ts`), which connects directly to the active profile's `/events` endpoint. See [Pages & routes](pages.md#route-table) for the full route-to-client matrix.
:::

## Data flow {#data-flow}

### Polling (`usePolledData`)

`usePolledData(fetcher, deps, { intervalMs })` drives every polled view:

- The initial fetch always executes immediately, even in a background-opened tab, so pages never stall on `Loading…`.
- Subsequent ticks self-schedule only after the previous request settles, preventing overlapping fetches.
- Timers stop while `document.hidden` is true (fetching immediately when the tab becomes visible) and pause on HTTP 401 until credentials or the target change or `refetch()` is called manually.
- Connection identity tracks `[activeProfileId, baseUrl, agentBaseUrl, token, agentToken]` plus caller `deps`. Any change synchronously hides stale state, aborts the active `AbortController`, and discards late responses.
- Same-scope refresh failures keep the last valid snapshot visible with an amber `OfflineBanner`, while identical serialized JSON responses skip React re-renders.

### Live SSE (`useActivityStream`)

`useActivityStream(queue?)` connects to `/events` or `/events/queues/:q` using a fetch-based reader (`src/lib/sse.ts`). Using `fetch` instead of native `EventSource` allows `Authorization: Bearer` headers and rejects non-`text/event-stream` proxy responses.

- Keeps a bounded 250-event ring buffer, cumulative status counters, and an O(1) `RollingRateCounter` (5-second window split into 100 ms circular `Uint32Array` buckets driven by monotonic `performance.now()`).
- Batches incoming job frames on a demand-driven 150 ms flush timer and updates the rolling rate on a 1 s interval that stops when idle. Both timers pause while the tab is hidden.
- Any delivered frame marks the stream connected. Clean stream closes and network drops reconnect with bounded backoff (`2s × 1..8`), while HTTP 401 stops reconnecting until `AuthGate` updates the token.

### 1-second throughput sampler (`useThroughputSeries`)

`useThroughputSeries(windowSize = 60)` runs independently of `connectionStore.refreshMs`. An in-flight-guarded 1-second poller calls `bq.overview()` (pausing when hidden after its first sample) and appends `push`, `complete`, `fail`, and backlog `depth` points, plus a `depthTrend()` slope helper, for `MetricsPro`.

### Fail-closed writes & job action gating

Every write runs behind a synchronous lease, validates strict `{ ok: true }` responses, and calls `refetch()`. High-impact authorized mutations (process Stop/Restart, Webhook deletion, Cron deletion, stale worker registry removal) require explicit confirmation.

Job lifecycle actions across `JobInspector` and `JobsPro` read one shared policy, `shared/flowOperationPolicy.ts::actionGates(state)` (re-exported by `src/lib/jobActions.ts`):

- Enabled where safe: Promote (`delayed`), Priority and Delay (`waiting`, `delayed`, `prioritized`), Data edit (runnable non-Flow jobs), Progress with optional message (`active`), and Wait for completion (non-terminal jobs).
- Always fail-closed: Cancel, Discard, Active Retry, DLQ Retry/Remove/Purge, Completed-job Requeue, Drain, Clean (except session-owned Benchmark cleanup), Obliterate, and DLQ retention (`maxAge` and `maxEntries` are read-only and omitted from saves; auto-retry can only be disabled).

See [API mapping](api-mapping.md#job-action-gating) for the exact state matrix.

### Governance: read-only mode and audit trail

`shared/governancePolicy.ts` defines which requests change state (`isMutatingRequest`) and how each one reads in the audit log (`describeAuditAction`). The same policy runs in three places:

- **Server:** `agent/governance/*` wraps the agent handler and the all-in-one `/api/*` proxy. With `DASHBOARD_READ_ONLY` it answers changes with `403 { readOnly: true }` before they reach Bunqueue or the agent; it always records them in `AuditTrail` (bounded memory window, optional JSON Lines file).
- **Browser:** `src/lib/governance.ts` reads the `bunqueue-dashboard-read-only` meta tag the server injects (or learns the mode from the first `403 { readOnly: true }`, per base URL). `confirmAction()` replaces `window.confirm` for state-changing actions and refuses up front in read-only mode; the `bq` transport fails changes locally before any request leaves.
- **Docker:** `docker/Caddyfile.proxy` applies the same method rule on its `/api/*` and `/brokers/*` proxies and logs each change as JSON.

### Server-managed brokers and operations endpoints

- `scripts/serveBrokers.ts` parses `DASHBOARD_BROKERS`; `scripts/serveUpstream.ts` gates and proxies both `/api/*` and `/brokers/<id>/*` (origin check, `BUNQUEUE_TOKEN`, failed-token lockout, governance), so a managed broker behaves exactly like `/api`.
- `scripts/serveOps.ts` answers `/-/healthz`, `/-/readyz`, `/-/metrics` (`scripts/serveMetrics.ts`, Prometheus text) and `/-/config`. The `/-/` prefix never collides with a dashboard route.
- `agent/governance/authLimiter.ts` counts wrong tokens per client address and answers `429` during a lockout, before any token comparison. The agent and the dashboard server share one instance through `Governance`.
- The browser reads `/-/config` at startup (`src/components/dashboard/stores/serverConnectionPolicy.ts`): it adds the managed brokers as `managed` connection profiles and, when the server restricts connections (CSP `connect-src 'self'`), refuses cross-origin profile URLs in the editor.

## Dual API clients (`bq` vs `api`)

| Client | File & types | Consumers | Strict `{ ok: false }` behavior |
| --- | --- | --- | --- |
| **`bq`** | `src/lib/bq.ts` + `src/lib/bqTypes.ts` | All Pro pages, native features, control agent UI | Throws `BqError` on non-2xx and HTTP-200 `{ ok: false }`. Carve-outs (`strict: false`): `health()` (accepts HTTP 503), `ready()` (accepts HTTP 503), `storage()`, and `waitForJob()`. |
| **`api`** | `src/lib/api.ts` + `src/lib/types.ts` | Classic (`*-classic`) pages, `Settings`, `ConnectionBadge` | Same strict `{ ok: false }` enforcement, with `strict: false` for `health()` and `storage()`. |

New work always uses `bq` or a feature-slice adapter backed by `bq`.

## Control agent security boundary

Because the control agent spawns OS processes, reads local SQLite files, and bridges TCP SDK calls, it binds `127.0.0.1` only and enforces five defenses: locked CORS (never `*`), Origin allowlist, Host allowlist (DNS-rebinding defense), constant-time `AGENT_TOKEN` verification, and managed-target pinning with streaming body caps.

In all-in-one deployments, the `/api/*` reverse proxy is gated independently by `BUNQUEUE_TOKEN`, separate from `AGENT_TOKEN`. See [Control agent security](agent.md#security) for the full threat model and proxy configuration rules.

## Theming

Styling uses Tailwind CSS with semantic CSS custom properties (`--bg`, `--surface`, `--surface-2`, `--line`, `--fg`, `--muted`, `--faint`, `--accent`, plus WCAG AA semantic status colors) mapped through `@theme inline`.

Three themes share one token set on `<html data-theme>`: `cyber` (default), `dark` (calm graphite), and `light`, with a custom `light:` Tailwind variant for light-only overrides. `test/theme-variants.test.tsx` checks that every theme defines the same tokens and that text and status colors clear WCAG AA on every surface. An inline pre-paint script in `index.html` plus `themeStore.initTheme()` apply the saved theme before React mounts to avoid flash-of-wrong-theme. Inter and JetBrains Mono variable fonts ship through Fontsource. Inter carries prose, labels, and navigation; JetBrains Mono carries data surfaces (tables, inputs, code, JSON, logs) and the terminal chrome (quick-view keybar, status footer, brand), with `.tnum` tabular numerals on counters, durations, and charts. The root size is fluid (`clamp(14px, 13.25px + 0.18vw, 16px)`) and every size is `rem`-based, so the whole interface scales together.
