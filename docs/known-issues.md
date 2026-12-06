---
title: Known issues
description: "Active Bunqueue safety gates, operational limits, security boundary rules, and a concise archive of resolved audits and historical fixes."
---

# Known issues & limits

This page separates **active limits and deliberate fail-closed safety gates** from **historical issues that have been resolved**. Every item is verified against the current dashboard and the pinned **Bunqueue** runtime in `package.json`.

## Part 1: Active limits & deliberate safety gates

### Bunqueue server-contract constraints

Several upstream HTTP and SDK mutations cannot be made atomic from a browser client. Where Bunqueue lacks job-generation, expected-state, or reverse-dependency preconditions, the dashboard fails closed at both the UI and transport layers:

| Surface / action | Status | Why it fails closed |
| --- | --- | --- |
| DLQ retry (`POST /queues/:q/dlq/retry`) | Disabled everywhere (DLQ, Jobs, Job Inspector) | Separate `GET` + `POST` has no atomic job-generation, state, or topology precondition. A job can be replaced under the same ID between read and write (ID-reuse TOCTOU). |
| Individual DLQ removal (`Queue.removeDlqJob`) | Not exposed | Accepts only queue + job ID with no generation precondition, risking deletion of a recreated job under the same custom ID. |
| Completed-job requeue (`POST /queues/:q/retry-completed`) | Disabled everywhere | Upstream `retryCompleted` resets a job without rebuilding dependency registration or original flow order. |
| DLQ retention (`maxAge`, `maxEntries`) & auto-retry | Display-only (`maxAge`/`maxEntries` omitted from saves; `autoRetry` can only be disabled) | Tightening `maxEntries` or `maxAge` triggers immediate evacuation or expiry without atomic dependency checks; enabling auto-retry hits the same flow-reconstruction gap. |
| Cancel, Discard, Active Retry, Drain, Clean, Obliterate, DLQ Purge | Disabled in operator UIs | Upstream exposes neither reverse-dependency inspection nor atomic expected-state checks, so deletion or active-job transitions can strand parent flows or duplicate side effects from a running worker. Session-owned Benchmark cleanup is the only `clean` exception. Flow SDK controls also block `updateData`, `retry`, `remove`, and `removeUnprocessedChildren`. |
| Cron creation (`POST /crons`) | Enabled with preflight + upsert confirmation | Upstream is a last-writer-wins upsert with no create-only CAS. The UI blocks existing names and runs a fresh preflight before `POST`, but two clients racing the same absent name can still overwrite each other. |
| HTTP rate limit & concurrency | Blind desired-state PUT/DELETE + Queue SDK readback | Bunqueue's HTTP API exposes `PUT`/`DELETE` without HTTP read endpoints. Queue Control pairs explicit replacement forms with live target-pinned Queue SDK readback (`getGlobalRateLimit`, `getGlobalConcurrency`, `getRateLimitTtl`, `isMaxed`); write receipts are never presented as server state. |

Removing these gates safely requires generation/state/topology-conditional APIs, flow-aware retry reconstruction, and create-only cron semantics in Bunqueue itself.

### Native operations scan & retention limits

Global Search (`/search`) and Failures (`/failures`) use bounded non-claiming offset reads capped at 100 queues, 5,000 job observations, 100 HTTP requests, 20 seconds, and 500 displayed matches. Partial coverage and unreachable profiles are reported explicitly, and concurrent queue writes can shift items across offset pages during a scan. Saved views live in browser `localStorage` without tokens or job payloads. See [Native operations](guide/native-operations.md).

Metric History (`/metrics/history`) requires a paired, running managed control agent to query `Queue.getMetrics`. Bunqueue owns bucket retention. Missing minutes and idle tails are shown as unknown rather than interpolated, and no historical latency percentiles are inferred.

Monitoring rules exported from `/monitoring` require an external Prometheus and Alertmanager installation. Native job event delivery uses broker Webhooks. Bunqueue OSS has no built-in RBAC, identity provider, or user-attributed audit API.

### Client-side Alerts & global-only p99

`useAlertEngine` evaluates rules on a 15 s poll only while a dashboard tab stays open, surfacing in-app toasts and optional desktop notifications. It is not away-from-desk paging, and email/webhook/Slack channels in `/alerts` have no server-side delivery backend in Bunqueue OSS (use native Webhooks or Prometheus/Alertmanager for unattended alerting).

Bunqueue exposes latency percentiles per TCP operation (`push`, `pull`, `ack`), not per queue. Any queue-scoped `p99_latency` alert rule therefore evaluates the global maximum operation p99.

### S3 Backup requires the local control agent

`/s3` drives the pinned Bunqueue backup CLI through the local control agent (`agent/backup/*`), applying only whitelisted `S3_*` keys and permitting restore only while the managed broker is stopped with an unchanged SQLite snapshot. Static hosting and external attach-only (`BUNQUEUE_MANAGED=0`) deployments cannot run host commands or prove an external broker has stopped; `/s3-classic` remains a read-only environment reference.

### Security boundary fail-closed rules

Non-loopback binds (`BIND_ADDR=0.0.0.0`), `TRUST_PROXY=1`, forwarding headers, public `Host` values, or explicit non-loopback `AGENT_ALLOWED_HOSTS` / `AGENT_ALLOWED_ORIGINS` switch the all-in-one server to network mode. In network mode, every `/agent/*` route fails closed (`403`) without `AGENT_TOKEN`, and every `/api/*` route fails closed (`403`) without `BUNQUEUE_TOKEN`.

With `BIND_ADDR=0.0.0.0`, every reachable hostname or IP must be listed in `AGENT_ALLOWED_HOSTS` or `AGENT_ALLOWED_ORIGINS`; the server never infers DHCP, container, or pod addresses. Reverse proxies that terminate TLS work because `/api` and `/agent` Origin checks compare hostnames; proxies that rewrite `Host` must allowlist their rewritten raw `Host`, overwrite `X-Forwarded-Host`, and set `TRUST_PROXY=1`. Direct `bun run agent` (`:6800`) stays loopback-only and must never be exposed behind a public proxy.

### Read-only mode and audit coverage

`DASHBOARD_READ_ONLY=1` is enforced by the dashboard server on its own `/api/*` proxy, its `/brokers/*` proxies and its `/agent/*` bridge, and by the Docker image on its `/api/*` and `/brokers/*` proxies. Read-only mode also restricts the page to `connect-src 'self'`, so fleet profiles cannot send the browser straight to another broker. With `DASHBOARD_ALLOW_DIRECT_BROKERS=1` they can, and then only the browser refuses those changes; list such brokers in `DASHBOARD_BROKERS` instead. `bun start` (development) governs `/agent/*` only.

The audit trail records changes made through the dashboard server. Changes made with the CLI, SDK workers, or another dashboard are not in it. The in-memory window resets on restart unless `DASHBOARD_AUDIT_LOG` points at a file. See [Audit log and read-only mode](guide/audit.md).

### Coverage scope & additive page overlap

`scripts/check-coverage.ts` enforces the 88% line / 89% function floor on non-`.tsx` logic modules (plus per-module critical floors). React components are verified primarily through Playwright E2E suites rather than unit coverage; all-scope percentages stay logged on every run.

Coexisting routes such as `/dlq`, `/dlq-control`, and `/dlq-classic` (along with all 11 `*-classic` pages) are intentional under the repository's additive convention. See [Pages & routes](pages.md#sidebar-page-mapping).

## Part 2: Historical fixes & resolved audits

The issues below were verified and resolved in earlier releases and remain protected by regression tests.

### Runtime and upstream fixes

- MCP TCP worker registration (`register_worker` returning ID `"0"` while storing another ID) was fixed upstream in Bunqueue. The managed browser suite verifies the real ID, heartbeat, UI display, and stale cleanup. See [MCP Server](guide/mcp.md).
- VitePress direct clean-URL 404s caused by the view-transition wrapper dropping `initialLoad` were fixed and are covered by `bun run test:e2e:docs` across every generated page.
- Copilot browser cancellation `AbortError` rejections on Stop (an upstream Vercel AI SDK telemetry promise bug) were fixed in `ai`, allowing the local patch to be removed while keeping browser-error assertions enabled.

### Process, SQLite & security hardening

- `/db/*` and Workflow SQLite reads run in isolated disposable worker processes (embedded inside compiled binaries alongside the backup worker) with enforceable 5 s deadlines, parent-exit supervision, and lifecycle-lease cleanup.
- `PUT /control/config` persists atomically (`fsync` + rename, `0600` in a `0700` directory on POSIX) to `AGENT_CONFIG_PATH` with per-restart `configRevision` seeds and explicit startup failure on corrupt snapshots.
- A 92-finding security audit closed agent CSRF-to-RCE (locked CORS, Origin allowlist, Host DNS-rebinding allowlist, end-to-end `AGENT_TOKEN`), gated remote `/api/*` behind `BUNQUEUE_TOKEN`, moved alert webhook/Slack URLs, S3 credentials, and Copilot keys strictly into memory, added `tsconfig.agent.json` typechecking for `agent/` and `scripts/`, and wired all release, Docker, and Pages jobs behind the full validation gate.
- Monotonic `procToken` guards resolved concurrent `stop()`/`start()` process orphaning; `agent/index.ts` and `scripts/dev.ts` clean up managed children on `SIGINT`/`SIGTERM`; process log pipes flush unterminated final chunks; Benchmark accounting became strictly run-scoped with foreign-job restoration.

### Performance, stability & UI sweeps

- Collapsed per-poll fan-outs onto `GET /queues/summary`, paginated every list table, added view-generation plus visibility and HTTP-401 pausing to `usePolledData`, moved SSE batch reversal outside React StrictMode updaters, treated any delivered SSE frame as live with bounded auto-reconnect, and replaced timestamp arrays with O(1) `RollingRateCounter`.
- Guarded `StatusBadge` against missing statuses, sanitized non-finite points in `AreaChart`, added plain-HTTP `execCommand('copy')` fallback and red `✕` error state to `CopyButton`, added pre-paint theme initialization in `index.html`, reset `ErrorBoundary` on `location.key`, fixed `JobInspector` 404 vs 5xx handling and content-seeded data edits, added `ServerControl` stale banners and port validation, stripped gzip headers in `scripts/serve.ts`, fixed `formatDuration` rounding, enabled `strictPort: true`, and aligned Classic pages with live API shapes.
