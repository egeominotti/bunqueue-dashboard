---
title: Pages & routes
description: "Verified route table from src/App.tsx, all 34 sidebar destinations, and behavior summaries for Pro, Native Operations, and Classic pages."
---

# Pages & routes

Every route registered in `src/App.tsx` renders inside one `AppLayout` shell (`Sidebar`, `Topbar`, and a scrollable `<main>` `<Outlet/>`), with app-wide and per-page `ErrorBoundary` wrappers (resetting on `location.key`) and a single `<Suspense fallback={<PageSkeleton />}>`.

Two page families coexist by design: Pro pages (`src/pages/control/*`, using `lib/bq.ts`) serve every primary operational path, while Classic pages (`src/pages/*`, using `lib/api.ts`) stay routable off-nav at `*-classic` paths under the additive convention. Newer capabilities live in hexagonal slices under `src/features/*`.

## Route table {#route-table}

Verified directly against `src/App.tsx`:

| Path | Component | Family | Client / data source |
| --- | --- | --- | --- |
| `/` | `pages/control/OverviewPro` | Pro | `bq` + SSE |
| `/fleet` | `pages/Fleet` | Multi-node | Captured direct server + agent probes |
| `/queues` | `pages/control/QueuesOverview` | Pro | `bq` |
| `/queues/:name` | `pages/control/QueueDetailPro` | Pro | `bq` |
| `/jobs` | `pages/control/JobsPro` | Pro | `bq` |
| `/search` | `features/discovery/GlobalSearch` | Native ops | Captured-profile `bq` reads |
| `/failures` | `features/discovery/FailureDiagnostics` | Native ops | Captured-profile `bq` jobs + DLQ reads |
| `/dlq` | `pages/control/DlqPro` | Pro | `bq` |
| `/cron` | `pages/control/CronManager` | Pro | `bq` |
| `/cron-manager` | `<Navigate to="/cron" replace />` | Redirect | Legacy bookmark alias |
| `/flows` | `pages/control/Flows` | Pro | `bq` + agent `/flows/*` |
| `/workflows` | `pages/control/Workflows` | Pro | `bq` + agent `/workflows/*` (Overview) |
| `/workflows/executions` | `pages/control/Workflows` | Pro | Active execution explorer |
| `/workflows/waiting` | `pages/control/Workflows` | Pro | Durable waiting & signal control |
| `/workflows/compensation` | `pages/control/Workflows` | Pro | Saga compensation control |
| `/workflows/archive` | `pages/control/Workflows` | Pro | Archive audit & maintenance |
| `/metrics` | `pages/control/MetricsPro` | Pro | `bq` + 1 s sampler |
| `/metrics/history` | `features/metric-history/MetricHistory` | Native ops | Agent `/queue-operations/:q/metrics` |
| `/monitoring` | `features/monitoring/MonitoringSetup` | Native ops | Prometheus exports + Webhook links |
| `/workers` | `pages/control/WorkersPro` | Pro | `bq` |
| `/logs` | `pages/control/LogsPro` | Pro | `bq` + SSE (`useActivityStream`) |
| `/alerts` | `pages/Alerts` | Client-side | `alertsStore` + `useAlertEngine` |
| `/server` | `pages/control/ServerControl` | Pro | `bq` + agent `/control/*` |
| `/add-job` | `pages/control/AddJob` | Pro | `bq` |
| `/jobs/bulk-add` | `pages/control/BulkAddJobs` | Pro | `bq` |
| `/job` | `pages/control/JobInspector` | Pro | `bq` |
| `/queue-control` | `pages/control/QueueControl` | Pro | `bq` + agent `/queue-operations/*` |
| `/dlq-control` | `pages/control/DlqControl` | Pro | `bq` |
| `/webhooks` | `pages/control/Webhooks` | Pro | `bq` |
| `/diagnostics` | `pages/control/Diagnostics` | Pro | `bq` |
| `/benchmark` | `pages/control/Benchmark` | Pro | `bq` |
| `/database` | `pages/control/Database` | Pro | Agent `/db/*` (read-only SQLite) |
| `/mcp` | `pages/control/McpServer` | Pro | Static setup & tool reference |
| `/usage` | `pages/control/UsagePro` | Pro | `bq` |
| `/s3` | `pages/control/S3BackupPro` | Pro | `bq` + agent `/backup/*` + `s3Store` |
| `/settings` | `pages/Settings` | Shared | `api`, `connectionStore`, `themeStore`, `displayStore` |
| `/audit` | `pages/control/AuditLog` | Governance | Agent `GET /audit` |
| `/overview-classic` | `pages/Overview` | Classic | `api` |
| `/queues-classic` | `pages/Queues` | Classic | `api` |
| `/queues-classic/:name` | `pages/QueueDetail` | Classic | `api` |
| `/jobs-classic` | `pages/Jobs` | Classic | `api` |
| `/dlq-classic` | `pages/Dlq` | Classic | `api` |
| `/cron-classic` | `pages/Cron` | Classic | `api` |
| `/metrics-classic` | `pages/Metrics` | Classic | `api` |
| `/workers-classic` | `pages/Workers` | Classic | `api` |
| `/logs-classic` | `pages/Logs` | Classic | `api` |
| `/usage-classic` | `pages/Usage` | Classic | `api` |
| `/s3-classic` | `pages/S3Backup` | Classic | `api` |
| `*` | `pages/NotFound` | Fallback | None |

## Sidebar navigation {#sidebar-page-mapping}

`src/components/layout/Sidebar.tsx` (`NAV`, shared with `CommandPalette`) exposes **35 destinations** across six groups:

| Group | Items (35 total) |
| --- | --- |
| Root (2) | Overview (`/`) · Fleet (`/fleet`) |
| Queues (6) | Queues (`/queues`) · Jobs (`/jobs`) · Global search (`/search`) · Failures (`/failures`) · Dead Letter Queue (`/dlq`) · Cron Jobs (`/cron`) |
| Workflow (6) | Overview (`/workflows`) · Job Flows (`/flows`) · Executions (`/workflows/executions`) · Waiting & Signals (`/workflows/waiting`) · Compensation (`/workflows/compensation`) · Archive (`/workflows/archive`) |
| Monitoring (6) | Metrics (`/metrics`) · Metric history (`/metrics/history`) · Monitoring setup (`/monitoring`) · Workers (`/workers`) · Logs (`/logs`) · Alerts (`/alerts`) |
| Control (9) | Server (`/server`) · Add Job (`/add-job`) · Bulk Add (`/jobs/bulk-add`) · Job Inspector (`/job`) · Queue Control (`/queue-control`) · DLQ Control (`/dlq-control`) · Webhooks (`/webhooks`) · Diagnostics (`/diagnostics`) · Benchmark (`/benchmark`) |
| Management (6) | Database (`/database`) · MCP (`/mcp`) · Usage (`/usage`) · S3 Backup (`/s3`) · Audit log (`/audit`) · Settings (`/settings`) |

::: info Three DLQ routes by design
`/dlq` (`DlqPro`) is the cross-queue dashboard, `/dlq-control` (`DlqControl`) is the focused single-queue triage view, and `/dlq-classic` (`Dlq`) is the retained classic page.
:::

## Overview, Fleet & native operations

| Route | Page | Behavior |
| --- | --- | --- |
| `/` | `OverviewPro` | Connection banner (host, uptime, memory) that flips to an amber stale state on refresh error; two stat-card rows, Queue Health grid, and live Recent Activity feed via `useActivityStream()`. |
| `/fleet` | `Fleet` | Independently probes every configured Bunqueue API and paired control agent, groups identical PostgreSQL target + namespace members, triggers per-node Start/Stop/Restart, and switches the active profile atomically. |
| `/search` | `GlobalSearch` | Bounded cross-profile, cross-queue job and correlation-ID search over non-claiming `bq` reads with URL state, saved browser views, scan budget indicators, and one-click profile-aware drill-in to Job Inspector. |
| `/failures` | `FailureDiagnostics` | Groups terminal failures and DLQ evidence across selected profiles with error signatures, attempt history, and source drill-in. |
| `/metrics/history` | `MetricHistory` | Native retained completion and terminal-failure bucket history (`1h`, `24h`, `7d`) from the target-pinned `Queue.getMetrics` agent bridge; reports unavailable when unmanaged. |
| `/monitoring` | `MonitoringSetup` | Generates Prometheus scrape configs and Alertmanager metric rules targeting `/prometheus`, alongside direct links to native broker Webhooks. |

## Control & operations (Pro)

| Route | Page | Behavior |
| --- | --- | --- |
| `/server` | `ServerControl` | Managed Start / Stop / Restart (with connection-count blast-radius confirmations) plus zero-downtime Reload TLS (`SIGHUP`, POSIX when `TLS_CERT_FILE` and `TLS_KEY_FILE` are set). Shows SQLite storage panel, always-editable config form with optimistic `configRevision` CAS and "Save & restart", colour-coded live process log tail, and amber stale banner if the agent disconnects. In `BUNQUEUE_MANAGED=0` external mode, renders read-only status. |
| `/add-job` | `AddJob` | Full Bunqueue enqueue form: first-class `name`, JSON payload, priority, delay, timeout, attempts, structured `backoff` (`fixed`/`exponential` + `maxDelay`), tags, `groupId` + `groupMaxSize`, `dependsOn`, `stallTimeout`, `stackTraceLimit`, `uniqueKey` + `dedup` (`ttl`/`extend`/`replace`), and full `RepeatOptions` (`every` or `pattern`, `limit`, `tz`, `startDate`, `endDate`, `immediately`, plus optional JSON override). Auto-routes through `/jobs/bulk` when bulk-only fields or `Count` (`1-10,000`) are used. Supports pre-fill via Clone from `JobInspector`. |
| `/jobs/bulk-add` | `BulkAddJobs` | Paste a JSON array or NDJSON. Spec mode preserves the validated `JobInput` subset (translating `jobId` to `customId`, enforcing 10,000-job / 64 MiB captured-JSON caps); Raw mode treats each item as `data`. |
| `/job` | `JobInspector` | Deep-linkable lookup by Job ID (`?id=`) or Custom ID (`?custom=`). Displays Kv metadata, editable Data (runnable non-Flow jobs), Result + JSON export, Error + stacktrace preview (262 KiB cap), Timeline, Backoff curve, Logs, and Children. Header includes Clone (pre-fills `/add-job`), View flow, and JSON download. State-gated action rail exposes Promote, Priority (+ LIFO), Delay, Progress with optional `progressMessage` (active jobs), and cancellable Wait for completion (15 s, non-terminal jobs). Distinguishes 404 from 5xx/network errors. |
| `/queue-control` | `QueueControl` | Queue selector, live counts, guarded Pause/Resume and Promote Delayed, blind desired-state Rate Limit / Concurrency forms paired with live target-pinned Queue SDK readback, Group policy and job inspection, Event-journal trim, and Stall / DLQ config forms (DLQ retention display-only; Drain/Clean/Retry-completed disabled). |
| `/cron` | `CronManager` | Schedule creation via cron expression (with 4 presets: Every 5m, Hourly, Daily 09:00, Midnight, plus browser-local next-runs preview) or interval ms. Exposes IANA `timezone`, `priority`, `maxLimit`, `uniqueKey`, overlap/worker/startup flags, `dedup` (`ttl`/`extend`/`replace`), and spawned-job options (structured backoff + `maxDelay`, `stallTimeout`, timeouts, cleanup flags), with explicit upsert preflight and confirmed deletion. |
| `/dlq-control` | `DlqControl` | Single-queue DLQ triage table with fail-closed notices for retry, removal, and purge. |
| `/dlq` | `DlqPro` | Cross-queue DLQ dashboard with queue/reason/search filters, pagination, Job Inspector links, and CSV export. |
| `/webhooks` | `Webhooks` | Create (URL, optional queue scope, HMAC secret, event checkboxes), inspect delivery counts, toggle enable/disable, and confirmed delete. |
| `/diagnostics` | `Diagnostics` | Concurrent probes of `/health`, `/storage`, `/stats`, `/healthz`, `/live`, `/ready`, and `/metrics`. Displays status/version/uptime/disk cards, manual Ping (RTT ms), TCP / WebSocket / SSE client counts, memory + manual GC, on-demand Heap stats, Prometheus endpoint card, lifetime totals, and copyable CLI diagnostics commands (`bunqueue doctor --json`, `bunqueue healthcheck`). |
| `/benchmark` | `Benchmark` | Isolated load generator on a random per-tab queue with empty-queue preflight, exact run-ID accounting, lease-token worker pool, foreign-job safety restoration, presets, live `AreaChart`, and run history. |
| `/flows` | `Flows` | HTTP DAG explorer, all five official `FlowProducer` creation modes, 14 safe Flow Job inspections (including paginated `getDependencies`), bounded completion wait, and safe durable mutations via the managed TCP adapter. |
| `/workflows/*` | `Workflows` | Temporal-style Workflow Engine console across five routes: overview stats/runtime controls (`initialize`/`reload`/`start`/`recover`), active executions, durable waiting/signals, saga compensation (`resume`/`abandon`), and terminal archive/cleanup. |
| `/database` | `Database` | Read-only SQLite inspector via agent `/db/*`: DB metadata, table list, schema/indexes/DDL, sortable + filterable data grid, row/cell detail drawer, 64 KiB slab-streamed CSV export, and read-only SQL runner (`SELECT`/`WITH`/`EXPLAIN`/`VALUES`/`PRAGMA`, 500-row cap, history, `EXPLAIN`, CSV/JSON export). |
| `/mcp` | `McpServer` | Static setup and inventory reference for `bunqueue-mcp`: stdio and opt-in Streamable HTTP (`BUNQUEUE_MCP_TRANSPORT=http`) configs, safety and profile flags (`BUNQUEUE_MCP_CONFIRM=destructive`, `BUNQUEUE_MCP_PROFILE=agent`, `BUNQUEUE_MCP_WORKFLOW_DB`, `bunqueue-mcp --doctor --json`), all 79 default tools across 12 categories, plus opt-in Workflow and Dynamic toolset tools, 5 resources, and 3 prompts. |

## Queues, Jobs, Monitoring & Management (Pro)

| Route | Page | Behavior |
| --- | --- | --- |
| `/queues` | `QueuesOverview` | Queue inventory over `bq.queuesSummary()` with search, global totals, and client pagination; rows drill into `/queues/:name`. |
| `/queues/:name` | `QueueDetailPro` | Deep-linkable per-queue operations: 8 state stat cards, recent jobs, connected queue workers (`QueueWorkersCard` via `/queues/:q/workers`), priority bucket histogram (`PriorityHistogram` via `/queues/:q/priority-counts`), live backlog-depth `AreaChart`, lifecycle/limits/Stall/DLQ controls, Obliterate visibly disabled, and links to Add Job, Metric History, Jobs, and DLQ. |
| `/jobs` | `JobsPro` | Single-queue server-paginated explorer with queue/state filters, page and bounded full CSV exports, stat cards, and checkbox multi-select (Promote is the only enabled lifecycle mutation via `actionGates`). |
| `/metrics` | `MetricsPro` | Rolling 60 s throughput and backlog `AreaChart`s (`useThroughputSeries`), error/success gauge, real per-operation latencies (`push`/`pull`/`ack` × p50/p95/p99), server overview Kv list, and per-queue counts table. |
| `/logs` | `LogsPro` | Filterable, paginated UI over the live 250-event SSE ring buffer (`useActivityStream`). |
| `/workers` | `WorkersPro` | Searchable, paginated worker registry with full telemetry: name and copyable ID, host and PID, linked queues, active/stale status, concurrency slots, linked current job ID, active/processed/failed counts, uptime, sortable Failed and Last Seen columns, isolated quarantine banner for malformed upstream rows, and confirmed registry-only cleanup for stale workers reporting zero active jobs. |
| `/usage` | `UsagePro` | Cumulative server counters, error rate, uptime (scaled from ms), and honest Storage health card (`diskFull` warning). |
| `/s3` | `S3BackupPro` | S3 env builder (`s3Store`, credentials memory-only) plus live Bunqueue backup status, object list, on-demand backup, and stop-gated snapshot-confirmed restore via the local agent. |

## Alerts, Settings & Classic pages

`/alerts` (`Alerts`) manages browser-local threshold rules (`alertsStore`) evaluated every 15 s by `useAlertEngine` (mounted app-wide via `AlertEngine`) with edge-triggered breach detection, cooldowns, toasts, and optional desktop notifications. See [Known issues](known-issues.md) for browser-only and global-p99 limits.

`/settings` (`Settings`) is shared across all page families. It manages up to 32 named connection profiles (`baseUrl` + `agentBaseUrl`), per-profile memory-only server/agent tokens, connection tests, theme toggle, Local or UTC timestamps, and global poll interval.

`/audit` (`AuditLog`) lists the newest changes recorded by the dashboard server (`GET /agent/audit`) with result, target, client and duration filters plus CSV export. See [Audit log and read-only mode](guide/audit.md).

The eleven off-nav Classic routes (`Overview`, `Queues`, `QueueDetail`, `Jobs`, `Dlq`, `Cron`, `Metrics`, `Workers`, `Logs`, `Usage`, `S3Backup`) use `lib/api.ts`. They stay aligned with live response shapes for regression safety while new work lands on Pro pages.
