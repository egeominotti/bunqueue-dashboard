---
title: Known issues
description: Check every active limit and disabled action of the dashboard with its reason and what to do instead, plus the history of resolved issues.
---

# Known issues & limits

This reference lists every active limit and deliberately disabled action, with its reason and what to do instead, followed by the issues that are resolved.

Every item is verified against the current dashboard and the Bunqueue runtime pinned in `package.json`.

## Disabled and restricted actions

Several upstream HTTP and SDK mutations cannot be made atomic from a browser. Bunqueue offers no job-generation, expected-state, or reverse-dependency precondition for them, so the dashboard fails closed in both the UI and the transport layer.

| What does not work | Why | What to do instead |
| --- | --- | --- |
| DLQ retry (`POST /queues/:q/dlq/retry`) is disabled in DLQ, Jobs, and Job Inspector. | A separate `GET` and `POST` has no atomic job-generation, state, or topology precondition. A job can be replaced under the same ID between read and write (ID-reuse TOCTOU). | Open the job in [Job Inspector](/guide/job-inspector) and use **Clone** to enqueue a fresh standalone copy. |
| Individual DLQ removal (`Queue.removeDlqJob`) is not exposed. | It accepts only a queue and a job ID, with no generation precondition. It could delete a recreated job that reuses the same custom ID. | Leave the entry in place. Broker retention (`maxAge`, `maxEntries`) evicts entries on its own. |
| Completed-job requeue (`POST /queues/:q/retry-completed`) is disabled everywhere. | Upstream `retryCompleted` resets a job without rebuilding dependency registration or the original flow order. | Use **Clone** in Job Inspector to enqueue a fresh standalone copy. |
| DLQ retention (`maxAge`, `maxEntries`) is display-only and left out of saves. | Tightening either value triggers immediate evacuation or expiry, with no atomic dependency check. | Read the current values in [Queue Control](/guide/queue-control). Change them with the Bunqueue SDK only after you confirm that no flow depends on the entries. |
| DLQ auto-retry can only be disabled, never enabled. | Enabling it hits the same flow-reconstruction gap as a manual retry. | Keep it off and re-enqueue jobs with **Clone**. |
| Cancel, Discard, Active Retry, Drain, Clean, Obliterate, and DLQ Purge are disabled in operator UIs. | Upstream exposes neither reverse-dependency inspection nor atomic expected-state checks. A deletion or an active-job transition can strand a parent flow or duplicate the side effects of a running worker. | Pause the queue in [Queues](/guide/queues) to stop new work. Run destructive cleanup with the Bunqueue SDK only after you confirm that no flow depends on the jobs. |
| Flow SDK controls block `updateData`, `retry`, `remove`, and `removeUnprocessedChildren`. | The same missing preconditions apply to Flow Jobs. | Use the safe Flow Job mutations in [Job Flows](/guide/flows). |
| Cron creation (`POST /crons`) can be overwritten by a racing client. | Upstream is a last-writer-wins upsert with no create-only CAS. The UI blocks existing names and runs a fresh preflight before `POST`, but two clients that race on the same absent name can still overwrite each other. | Reload the list after you save and confirm that the schedule is yours. |
| HTTP rate limit and concurrency have no HTTP readback. | The Bunqueue HTTP API exposes `PUT` and `DELETE` for them, with no read endpoint. A write receipt is never presented as server state. | Read the live values in Queue Control, through the Queue SDK readback (`getGlobalRateLimit`, `getGlobalConcurrency`, `getRateLimitTtl`, `isMaxed`). |

- Session-owned Benchmark cleanup is the only `clean` exception.
- The Queue SDK readback is target-pinned and paired with explicit replacement forms in Queue Control.
- Removing these gates safely needs three things in Bunqueue itself: APIs conditional on generation, state, and topology, flow-aware retry reconstruction, and create-only cron semantics.

## Search, history, and monitoring

| What does not work | Why | What to do instead |
| --- | --- | --- |
| Global Search (`/search`) and Failures (`/failures`) do not scan without bounds. | They use bounded, non-claiming offset reads, capped at 100 queues, 5,000 job observations, 100 HTTP requests, 20 seconds, and 500 displayed matches. | Narrow the filters and scan again. Partial coverage and unreachable profiles are reported explicitly. |
| A scan can miss or repeat an item. | Concurrent queue writes can shift items across offset pages during a scan. | Scan again when a result looks incomplete. |
| Saved views do not follow you to another browser. | They live in browser `localStorage`, without tokens or job payloads. | Recreate the view in the other browser. |
| Metric History (`/metrics/history`) is unavailable without an agent. | It queries `Queue.getMetrics`, which needs a paired, running managed control agent. | Pair the profile with a managed agent, or scrape `/prometheus` for external history. |
| Metric History has gaps and no latency percentiles. | Bunqueue owns bucket retention. Missing minutes and idle tails are shown as unknown, not interpolated, and no historical percentile is inferred. | Use an external Prometheus for longer retention. |
| Rules exported from `/monitoring` do nothing on their own. | They need an external Prometheus and Alertmanager installation. Native job event delivery uses broker Webhooks. | Install Prometheus and Alertmanager, or register a Webhook in [Webhooks](/guide/webhooks). |
| There are no user accounts or per-user audit entries. | Bunqueue OSS has no built-in RBAC, identity provider, or user-attributed audit API. | Put the dashboard behind your own authenticating proxy, and use read-only mode for viewers. |

[Search, Failures & History](/guide/native-operations) documents these screens.

## Alerts

| What does not work | Why | What to do instead |
| --- | --- | --- |
| Alerts do not fire when no dashboard tab is open. | `useAlertEngine` evaluates rules on a 15 s poll in the browser. It raises in-app toasts and optional desktop notifications, not away-from-desk paging. | Use native Webhooks or Prometheus and Alertmanager for unattended alerting. |
| The email, webhook, and Slack channels in `/alerts` do not deliver. | Bunqueue OSS has no server-side delivery backend for them. | Use native Webhooks or Prometheus and Alertmanager. |
| A queue-scoped `p99_latency` rule is not queue-specific. | Bunqueue exposes latency percentiles per TCP operation (`push`, `pull`, `ack`), not per queue. The rule evaluates the global maximum operation p99. | Read it as a broker-wide signal. |

## S3 Backup

| What does not work | Why | What to do instead |
| --- | --- | --- |
| `/s3` does not work on static hosting or in external attach-only mode (`BUNQUEUE_MANAGED=0`). | The page drives the pinned Bunqueue backup CLI through the local control agent (`agent/backup/*`). Those deployments cannot run host commands or prove that an external broker has stopped. | Run the all-in-one server with a managed broker. `/s3-classic` remains a read-only environment reference. |
| Restore is refused while the broker runs or after the database changed. | Restore is allowed only while the managed broker is stopped and the SQLite snapshot is unchanged. | Stop the broker in Server Control, then restore. |
| Only some `S3_*` settings can be saved. | The agent applies whitelisted `S3_*` keys only. | Set any other variable through `extraEnv` in [Server Control](/guide/server). |

## Remote access

| What does not work | Why | What to do instead |
| --- | --- | --- |
| Every `/agent/*` route returns `403` in network mode without `AGENT_TOKEN`. | The all-in-one server fails closed for remote clients. | Set `AGENT_TOKEN`. |
| Every `/api/*` route returns `403` in network mode without `BUNQUEUE_TOKEN`. | The same fail-closed rule covers the admin proxy. | Set `BUNQUEUE_TOKEN`. |
| With `BIND_ADDR=0.0.0.0`, a hostname or IP that is not listed is refused. | The server never infers DHCP, container, or pod addresses. | List every reachable hostname or IP in `AGENT_ALLOWED_HOSTS` or `AGENT_ALLOWED_ORIGINS`. |
| A proxy that rewrites `Host` is refused. | The Host allowlist sees the rewritten value. | Allowlist the rewritten raw `Host`, overwrite `X-Forwarded-Host`, and set `TRUST_PROXY=1`. |
| Direct `bun run agent` (`:6800`) cannot be published. | It stays loopback-only by design. | Never expose it behind a public proxy. Publish the all-in-one server. |

Any of these switches the all-in-one server to network mode:

- A non-loopback bind (`BIND_ADDR=0.0.0.0`).
- `TRUST_PROXY=1`.
- Forwarding headers on the request.
- A public `Host` value.
- An explicit non-loopback entry in `AGENT_ALLOWED_HOSTS` or `AGENT_ALLOWED_ORIGINS`.

A reverse proxy that terminates TLS works, because the `/api` and `/agent` Origin checks compare hostnames. [Control Agent](/agent#security) has the full rules.

## Read-only mode and audit coverage

| What does not work | Why | What to do instead |
| --- | --- | --- |
| With `DASHBOARD_ALLOW_DIRECT_BROKERS=1`, read-only mode is not enforced by a server for direct brokers. | The browser talks to those brokers directly, so only the browser refuses the changes. | List those brokers in `DASHBOARD_BROKERS`, so the server proxies and gates them. |
| `bun start` (development) does not make `/api/*` read-only. | The development launcher governs `/agent/*` only. | Test read-only mode with the all-in-one server or the Docker image. |
| The audit trail misses changes made elsewhere. | It records changes made through the dashboard server. Changes from the CLI, SDK workers, or another dashboard never pass through it. | Treat it as the record of this dashboard only. |
| The audit window is empty after a restart. | The in-memory window resets on restart. | Point `DASHBOARD_AUDIT_LOG` at a file. |

Where `DASHBOARD_READ_ONLY=1` is enforced:

| Deployment | Enforced on |
| --- | --- |
| Dashboard server | Its own `/api/*` proxy, its `/brokers/*` proxies, and its `/agent/*` bridge |
| Docker image | Its `/api/*` and `/brokers/*` proxies |

Read-only mode also restricts the page to `connect-src 'self'`, so a fleet profile cannot send the browser straight to another broker. [Audit & Read-only](/guide/audit) documents both features.

## By design

| What you notice | Why | What to do |
| --- | --- | --- |
| Unit coverage floors skip React components. | `scripts/check-coverage.ts` enforces the 88% line and 89% function floor on non-`.tsx` logic modules, plus per-module critical floors. Components are verified mainly through Playwright E2E suites. | Read the all-scope percentages, which are logged on every run. |
| `/dlq`, `/dlq-control`, and `/dlq-classic` coexist, along with all 11 `*-classic` pages. | The repository follows an additive convention: new pages are added and old ones stay. | Use the Pro routes. [Pages & Routes](/pages#sidebar-page-mapping) lists them. |

## Resolved

These issues were verified and fixed in earlier releases. Regression tests protect each fix.

::: details Runtime and upstream fixes

| Issue | Resolution |
| --- | --- |
| MCP TCP worker registration: `register_worker` returned ID `"0"` while it stored another ID. | Fixed upstream in Bunqueue. The managed browser suite verifies the real ID, heartbeat, UI display, and stale cleanup described in [MCP Server](/guide/mcp). |
| VitePress direct clean URLs returned `404`, because the view-transition wrapper dropped `initialLoad`. | Fixed, and covered by `bun run test:e2e:docs` on every generated page. |
| Copilot browser cancellation raised `AbortError` rejections on Stop (an upstream Vercel AI SDK telemetry promise bug). | Fixed in `ai`. The local patch is removed and the browser-error assertions stay enabled. |

:::

::: details Process, SQLite, and security hardening

| Area | Fix |
| --- | --- |
| SQLite reads | `/db/*` and Workflow SQLite reads run in isolated disposable worker processes with enforceable 5 s deadlines, parent-exit supervision, and lifecycle-lease cleanup. Compiled binaries embed the worker next to the backup worker. |
| Config persistence | `PUT /control/config` persists atomically to `AGENT_CONFIG_PATH` (`fsync` and rename, `0600` in a `0700` directory on POSIX). It uses per-restart `configRevision` seeds and fails startup explicitly on a corrupt snapshot. |
| Agent CSRF-to-RCE | A 92-finding security audit closed it with locked CORS, the Origin allowlist, the Host DNS-rebinding allowlist, and end-to-end `AGENT_TOKEN`. |
| Remote `/api/*` | Gated behind `BUNQUEUE_TOKEN`. |
| Secrets | Alert webhook and Slack URLs, S3 credentials, and Copilot keys moved strictly into memory. |
| Typechecking | `tsconfig.agent.json` typechecks `agent/` and `scripts/`. |
| CI gates | All release, Docker, and Pages jobs sit behind the full validation gate. |
| Process races | Monotonic `procToken` guards resolved the process orphaning caused by concurrent `stop()` and `start()`. |
| Child cleanup | `agent/index.ts` and `scripts/dev.ts` clean up managed children on `SIGINT` and `SIGTERM`. |
| Process logs | Log pipes flush unterminated final chunks. |
| Benchmark | Accounting is strictly run-scoped, with foreign-job restoration. |

:::

::: details Performance, stability, and UI sweeps

| Area | Fix |
| --- | --- |
| Polling fan-out | Collapsed per-poll fan-outs onto `GET /queues/summary`. |
| List tables | Paginated every list table. |
| `usePolledData` | Added view generations, plus pausing in a hidden tab and on HTTP `401`. |
| SSE batching | Moved batch reversal outside the React StrictMode updaters. |
| SSE liveness | Any delivered frame counts as live, with bounded auto-reconnect. |
| Event rate | Replaced timestamp arrays with the O(1) `RollingRateCounter`. |
| `StatusBadge` | Guarded against missing statuses. |
| `AreaChart` | Sanitized non-finite points. |
| `CopyButton` | Added the plain-HTTP `execCommand('copy')` fallback and the red `✕` error state. |
| Theme | Added pre-paint theme initialization in `index.html`. |
| `ErrorBoundary` | Resets on `location.key`. |
| `JobInspector` | Fixed `404` versus 5xx handling and content-seeded data edits. |
| `ServerControl` | Added stale banners and port validation. |
| `scripts/serve.ts` | Strips gzip headers. |
| `formatDuration` | Fixed rounding. |
| Vite dev server | Enabled `strictPort: true`. |
| Classic pages | Aligned with the live API shapes. |

:::
