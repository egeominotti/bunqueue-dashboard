---
title: Pages & routes
description: Look up every route registered in src/App.tsx with its component, page family, data source, sidebar position, and a summary of what it does.
---

# Pages & routes

This reference lists every route registered in `src/App.tsx`, the component and client behind it, and its place in the sidebar.

`src/App.tsx` registers 50 routes: 37 primary routes, 1 redirect, 11 Classic routes, and 1 fallback. All render inside one `AppLayout` shell, described in [Architecture](/architecture).

| Family | Directory | Client |
| --- | --- | --- |
| Pro | `src/pages/control/*` | `lib/bq.ts`. Serves every primary operational path. |
| Native operations | `src/features/*` | `bq` reads and agent adapters. Newer capabilities, built as feature slices. |
| Classic | `src/pages/*` | `lib/api.ts`. Routable off-nav at `*-classic` paths, kept under the additive convention. |

## Route table {#route-table}

Verified against `src/App.tsx`.

### Primary routes

| Path | Component | Family | Client or data source |
| --- | --- | --- | --- |
| `/` | `pages/control/OverviewPro` | Pro | `bq` and SSE |
| `/fleet` | `pages/Fleet` | Multi-node | Captured direct server and agent probes |
| `/queues` | `pages/control/QueuesOverview` | Pro | `bq` |
| `/queues/:name` | `pages/control/QueueDetailPro` | Pro | `bq` |
| `/jobs` | `pages/control/JobsPro` | Pro | `bq` |
| `/search` | `features/discovery/GlobalSearch` | Native ops | Captured-profile `bq` reads |
| `/failures` | `features/discovery/FailureDiagnostics` | Native ops | Captured-profile `bq` jobs and DLQ reads |
| `/dlq` | `pages/control/DlqPro` | Pro | `bq` |
| `/cron` | `pages/control/CronManager` | Pro | `bq` |
| `/cron-manager` | `<Navigate to="/cron" replace />` | Redirect | Legacy bookmark alias |
| `/flows` | `pages/control/Flows` | Pro | `bq` and agent `/flows/*` |
| `/workflows` | `pages/control/Workflows` | Pro | `bq` and agent `/workflows/*` (Overview) |
| `/workflows/executions` | `pages/control/Workflows` | Pro | Active execution explorer |
| `/workflows/waiting` | `pages/control/Workflows` | Pro | Durable waiting and signal control |
| `/workflows/compensation` | `pages/control/Workflows` | Pro | Saga compensation control |
| `/workflows/archive` | `pages/control/Workflows` | Pro | Archive audit and maintenance |
| `/metrics` | `pages/control/MetricsPro` | Pro | `bq` and the 1 s sampler |
| `/metrics/history` | `features/metric-history/MetricHistory` | Native ops | Agent `/queue-operations/:q/metrics` |
| `/monitoring` | `features/monitoring/MonitoringSetup` | Native ops | Prometheus exports and Webhook links |
| `/workers` | `pages/control/WorkersPro` | Pro | `bq` |
| `/relay` | `features/relay/ui/RelayInspector` | Native ops | Agent `/relay/*` (read-only Relay TCP introspection) |
| `/logs` | `pages/control/LogsPro` | Pro | `bq` and SSE (`useActivityStream`) |
| `/alerts` | `pages/Alerts` | Client-side | `alertsStore` and `useAlertEngine` |
| `/server` | `pages/control/ServerControl` | Pro | `bq` and agent `/control/*` |
| `/add-job` | `pages/control/AddJob` | Pro | `bq` |
| `/jobs/bulk-add` | `pages/control/BulkAddJobs` | Pro | `bq` |
| `/job` | `pages/control/JobInspector` | Pro | `bq` |
| `/queue-control` | `pages/control/QueueControl` | Pro | `bq` and agent `/queue-operations/*` |
| `/dlq-control` | `pages/control/DlqControl` | Pro | `bq` |
| `/webhooks` | `pages/control/Webhooks` | Pro | `bq` |
| `/diagnostics` | `pages/control/Diagnostics` | Pro | `bq` |
| `/benchmark` | `pages/control/Benchmark` | Pro | `bq` |
| `/database` | `pages/control/Database` | Pro | Agent `/db/*` (read-only SQLite) |
| `/mcp` | `pages/control/McpServer` | Pro | Static setup and tool reference |
| `/usage` | `pages/control/UsagePro` | Pro | `bq` |
| `/s3` | `pages/control/S3BackupPro` | Pro | `bq`, agent `/backup/*`, and `s3Store` |
| `/audit` | `pages/control/AuditLog` | Governance | Agent `GET /audit` |
| `/settings` | `pages/Settings` | Shared | Captured health probe, `connectionStore`, `themeStore`, `displayStore` |

### Classic and fallback routes

| Path | Component | Family | Client |
| --- | --- | --- | --- |
| `/overview-classic` | `pages/Overview` | Classic | `api` |
| `/queues-classic` | `pages/Queues` | Classic | `api` |
| `/queues-classic/:name` | `pages/QueueDetail` | Classic | `api` |
| `/jobs-classic` | `pages/Jobs` | Classic | `api` |
| `/dlq-classic` | `pages/Dlq` | Classic | `api` |
| `/cron-classic` | `pages/Cron` | Classic | `api` |
| `/metrics-classic` | `pages/Metrics` | Classic | `api` |
| `/workers-classic` | `pages/Workers` | Classic | `api` |
| `/logs-classic` | `pages/Logs` | Classic | `api` and SSE |
| `/usage-classic` | `pages/Usage` | Classic | `api` |
| `/s3-classic` | `pages/S3Backup` | Classic | `api` |
| `*` | `pages/NotFound` | Fallback | None |

## Sidebar navigation {#sidebar-page-mapping}

`NAV` in `src/components/layout/navigation.ts` defines 36 destinations: 12 main entries, eight of them with related pages. The sidebar, `CommandPalette`, and the breadcrumbs read the same list.

An entry shows its pages while you are on one of them, or when you open it with its arrow.

| Main entry | Pages under it |
| --- | --- |
| Overview (`/`) | None |
| Queues (`/queues`) | Queue Control (`/queue-control`) |
| Jobs (`/jobs`) | Global search (`/search`) · Job Inspector (`/job`) · Add Job (`/add-job`) · Bulk Add (`/jobs/bulk-add`) |
| Failures (`/failures`) | Dead Letter Queue (`/dlq`) · DLQ Control (`/dlq-control`) |
| Cron Jobs (`/cron`) | None |
| Workflows (`/workflows`) | Executions (`/workflows/executions`) · Waiting & Signals (`/workflows/waiting`) · Compensation (`/workflows/compensation`) · Archive (`/workflows/archive`) · Job Flows (`/flows`) |
| Workers (`/workers`) | None |
| Metrics (`/metrics`) | Metric history (`/metrics/history`) · Usage (`/usage`) · Monitoring setup (`/monitoring`) · Benchmark (`/benchmark`) |
| Logs (`/logs`) | Audit log (`/audit`) |
| Alerts (`/alerts`) | Webhooks (`/webhooks`) |
| Server (`/server`) | Fleet (`/fleet`) · Database (`/database`) · S3 Backup (`/s3`) · Relay (`/relay`) · MCP (`/mcp`) · Diagnostics (`/diagnostics`) |
| Settings (`/settings`) | None |

Three DLQ routes exist by design:

| Route | Component | Purpose |
| --- | --- | --- |
| `/dlq` | `DlqPro` | Cross-queue dashboard |
| `/dlq-control` | `DlqControl` | Focused single-queue triage |
| `/dlq-classic` | `Dlq` | Retained Classic page |

## Overview, Fleet, and native operations

| Route | Component | What it does | Guide |
| --- | --- | --- | --- |
| `/` | `OverviewPro` | Says first whether all is well or what needs attention, with a link to each item (`overview/attention.ts`). Then throughput, latency, totals, the six busiest queues, and a live Recent Activity feed from `useActivityStream()`. | [Overview](/guide/overview) |
| `/fleet` | `Fleet` | Probes every configured Bunqueue API and paired control agent independently, and groups members with the same PostgreSQL target and namespace. Runs per-node Start, Stop, and Restart, and switches the active profile atomically. | [Fleet](/guide/fleet) |
| `/search` | `GlobalSearch` | Bounded job and correlation-ID search across profiles and queues, over non-claiming `bq` reads. Keeps URL state, saved browser views, scan budget indicators, and a profile-aware drill-in to Job Inspector. | [Search, Failures & History](/guide/native-operations) |
| `/failures` | `FailureDiagnostics` | Groups terminal failures and DLQ evidence across the selected profiles. Shows error signatures, attempt history, and a source drill-in. | [Search, Failures & History](/guide/native-operations) |
| `/metrics/history` | `MetricHistory` | Retained completion and terminal-failure buckets (`1h`, `24h`, `7d`) from the target-pinned `Queue.getMetrics` agent bridge. Reports unavailable when the broker is unmanaged. | [Search, Failures & History](/guide/native-operations) |
| `/monitoring` | `MonitoringSetup` | Generates Prometheus scrape configs and Alertmanager metric rules that target `/prometheus`. Links to the broker's native Webhooks. | [Search, Failures & History](/guide/native-operations) |
| `/relay` | `RelayInspector` | Read-only Relay namespaces with counts, and paged nodes (lease, heartbeat, backlog, dropped), subscriptions, patterns, and retained-message previews through the target-pinned agent bridge. | [Relay](/guide/relay) |

## Queues, jobs, and monitoring

| Route | Component | What it does | Guide |
| --- | --- | --- | --- |
| `/queues` | `QueuesOverview` | Queue inventory over `bq.queuesSummary()` with search, global totals, and client pagination. Rows open `/queues/:name`. | [Queues](/guide/queues) |
| `/queues/:name` | `QueueDetailPro` | 8 state cards, recent jobs, connected workers (`/queues/:q/workers`), a priority histogram (`/queues/:q/priority-counts`), and a live backlog-depth `AreaChart`. Lifecycle, limit, Stall, and DLQ controls, with Obliterate visibly disabled. | [Queues](/guide/queues) |
| `/jobs` | `JobsPro` | Server-paginated explorer for one queue with queue and state filters, stat cards, and page or bounded full CSV exports. Checkbox multi-select, where Promote is the only enabled lifecycle mutation (`actionGates`). | [Jobs Explorer](/guide/jobs) |
| `/dlq` | `DlqPro` | Cross-queue DLQ dashboard with queue, reason, and search filters. Pagination, Job Inspector links, and CSV export. | [Dead Letter Queue](/guide/dlq) |
| `/cron` | `CronManager` | Creates schedules from a cron expression or an interval in ms, with an upsert preflight and confirmed deletion. [Cron fields](#cron-fields) lists the options. | [Cron Jobs](/guide/cron) |
| `/metrics` | `MetricsPro` | Rolling 60 s throughput and backlog `AreaChart`s (`useThroughputSeries`) and an error or success gauge. Per-operation latencies (`push`, `pull`, `ack` at p50, p95, p99), a server overview list, and a per-queue counts table. | [Metrics](/guide/metrics) |
| `/workers` | `WorkersPro` | Searchable, paginated worker registry. [Worker columns](#worker-columns) lists the telemetry and the cleanup rule. | [Workers](/guide/workers) |
| `/logs` | `LogsPro` | Filterable, paginated view over the live 250-event SSE ring buffer (`useActivityStream`). | [Live Logs](/guide/logs) |
| `/alerts` | `Alerts` | Browser-local threshold rules (`alertsStore`), evaluated every 15 s by `useAlertEngine`. Edge-triggered breaches, cooldowns, toasts, and optional desktop notifications. | [Alerts](/guide/alerts) |

`useAlertEngine` is mounted app-wide through `AlertEngine`. [Known Issues](/known-issues) covers the browser-only and global-p99 limits of alerts.

### Cron fields {#cron-fields}

| Group | Fields |
| --- | --- |
| Schedule | Cron expression with 4 presets (Every 5m, Hourly, Daily 09:00, Midnight) and a browser-local next-runs preview, or an interval in ms |
| Options | IANA `timezone`, `priority`, `maxLimit`, `uniqueKey`, the overlap, worker, and startup flags, `dedup` (`ttl`, `extend`, `replace`) |
| Spawned-job options | Structured backoff with `maxDelay`, `stallTimeout`, timeouts, cleanup flags |

### Worker columns {#worker-columns}

| Item | Detail |
| --- | --- |
| Identity | Name and copyable ID, host and PID, linked queues |
| State | Active or stale status, concurrency slots, linked current job ID, uptime |
| Counters | Active, processed, and failed counts, with sortable Failed and Last Seen columns |
| Malformed rows | An isolated quarantine banner. One bad upstream row does not fail the view. |
| Cleanup | Confirmed, registry-only, and only for stale workers that report zero active jobs |

## Workflow

| Route | Component | What it does | Guide |
| --- | --- | --- | --- |
| `/flows` | `Flows` | HTTP DAG explorer and all five official `FlowProducer` creation modes. 14 safe Flow Job inspections (with paginated `getDependencies`), a bounded completion wait, and safe durable mutations through the managed TCP adapter. | [Job Flows](/guide/flows) |
| `/workflows/*` | `Workflows` | Workflow Engine console on five routes: overview stats and runtime controls (`initialize`, `reload`, `start`, `recover`), active executions, and durable waiting with signals. Saga compensation (`resume`, `abandon`) and terminal archive and cleanup. | [Workflow Engine](/guide/workflows) |

## Control

| Route | Component | What it does | Guide |
| --- | --- | --- | --- |
| `/server` | `ServerControl` | Managed Start, Stop, and Restart with connection-count confirmations, plus Reload TLS. [Server Control panels](#server-control-panels) lists the rest. | [Server Control](/guide/server) |
| `/add-job` | `AddJob` | Full Bunqueue enqueue form ([Add Job fields](#add-job-fields)), pre-filled by Clone from `JobInspector`. Routes through `/jobs/bulk` when a bulk-only field or `Count` (`1-10,000`) is used. | [Add Job](/guide/add-job) |
| `/jobs/bulk-add` | `BulkAddJobs` | Accepts a pasted JSON array or NDJSON, capped at 10,000 jobs and 64 MiB of captured JSON. Spec mode keeps the validated `JobInput` subset and translates `jobId` to `customId`, while Raw mode treats each item as `data`. | [Bulk Add Jobs](/guide/bulk-add) |
| `/job` | `JobInspector` | Deep-linkable lookup by Job ID (`?id=`) or Custom ID (`?custom=`) that tells a `404` apart from 5xx and network errors. [Job Inspector panels](#job-inspector-panels) lists panels and actions. | [Job Inspector](/guide/job-inspector) |
| `/queue-control` | `QueueControl` | Queue selector, live counts, guarded Pause, Resume, and Promote Delayed. [Queue Control panels](#queue-control-panels) lists the forms. | [Queue Control](/guide/queue-control) |
| `/dlq-control` | `DlqControl` | Single-queue DLQ triage table. Shows fail-closed notices for retry, removal, and purge. | [DLQ Control](/guide/dlq-control) |
| `/webhooks` | `Webhooks` | Create a webhook (URL, optional queue scope, HMAC secret, event checkboxes) and inspect delivery counts. Toggle enable or disable, and delete after confirmation. | [Webhooks](/guide/webhooks) |
| `/diagnostics` | `Diagnostics` | Concurrent probes of `/health`, `/storage`, `/stats`, `/healthz`, `/live`, `/ready`, and `/metrics`. [Diagnostics panels](#diagnostics-panels) lists the cards. | [Diagnostics](/guide/diagnostics) |
| `/benchmark` | `Benchmark` | Isolated load generator on a random per-tab queue, with an empty-queue preflight, exact run-ID accounting, and a lease-token worker pool. Foreign-job safety restoration, presets, a live `AreaChart`, and run history. | [Benchmark](/guide/benchmark) |

### Server Control panels {#server-control-panels}

| Panel | Detail |
| --- | --- |
| Reload TLS | Zero-downtime `SIGHUP`, on POSIX, when `TLS_CERT_FILE` and `TLS_KEY_FILE` are set |
| Storage | SQLite storage panel |
| Config form | Always editable, with optimistic `configRevision` CAS and **Save & restart** |
| Process log | Colour-coded live tail |
| Agent disconnect | Amber stale banner |
| External mode | With `BUNQUEUE_MANAGED=0`, the page renders read-only status |

### Add Job fields {#add-job-fields}

| Group | Fields |
| --- | --- |
| Core | First-class `name`, JSON payload, priority, delay, timeout, attempts, tags |
| Backoff | Structured `backoff` (`fixed` or `exponential`, with `maxDelay`) |
| Grouping and dependencies | `groupId` with `groupMaxSize`, `dependsOn` |
| Stall and errors | `stallTimeout`, `stackTraceLimit` |
| Deduplication | `uniqueKey` with `dedup` (`ttl`, `extend`, `replace`) |
| Repeat | Full `RepeatOptions` (`every` or `pattern`, `limit`, `tz`, `startDate`, `endDate`, `immediately`), plus an optional JSON override |

### Job Inspector panels {#job-inspector-panels}

| Area | Detail |
| --- | --- |
| Panels | Kv metadata, editable Data (runnable non-Flow jobs), Result with JSON export, Timeline, Backoff curve, Logs, Children |
| Error | Error with a stacktrace preview capped at 262,144 characters |
| Header | Clone (pre-fills `/add-job`), View flow, JSON download |
| Action rail | State-gated Promote, Priority (with LIFO), Delay, and Progress with optional `progressMessage` (active jobs) |
| Wait | Cancellable Wait for completion: 15 s, non-terminal jobs |

### Queue Control panels {#queue-control-panels}

| Panel | Detail |
| --- | --- |
| Rate limit and concurrency | Blind desired-state forms, paired with live target-pinned Queue SDK readback |
| Groups | Group policy and job inspection |
| Events | Event-journal trim |
| Stall and DLQ config | DLQ retention is display-only |
| Disabled | Drain, Clean, and Retry-completed |

### Diagnostics panels {#diagnostics-panels}

| Panel | Detail |
| --- | --- |
| Cards | Status, version, uptime, and disk |
| Ping | Manual Ping with RTT in ms |
| Clients | TCP, WebSocket, and SSE client counts |
| Memory | Memory with manual GC, and on-demand Heap stats |
| Other | Prometheus endpoint card and lifetime totals |
| CLI commands | Copyable `bunqueue doctor --json` and `bunqueue healthcheck` |

## Management

| Route | Component | What it does | Guide |
| --- | --- | --- | --- |
| `/database` | `Database` | Read-only SQLite inspector through agent `/db/*`. [Database panels](#database-panels) lists the tools. | [Database](/guide/database) |
| `/mcp` | `McpServer` | Static setup and inventory reference for `bunqueue-mcp`. [MCP reference content](#mcp-reference-content) lists what it shows. | [MCP Server](/guide/mcp) |
| `/usage` | `UsagePro` | Cumulative server counters, error rate, and uptime (scaled from ms). A Storage health card with a `diskFull` warning. | [Usage](/guide/usage) |
| `/s3` | `S3BackupPro` | S3 env builder (`s3Store`, credentials in memory only) with live backup status and the object list. On-demand backup, and a stop-gated, snapshot-confirmed restore through the local agent. | [S3 Backup](/guide/s3) |
| `/audit` | `AuditLog` | Newest changes recorded by the dashboard server (`GET /agent/audit`). Result, target, client, and duration filters, plus CSV export. | [Audit & Read-only](/guide/audit) |
| `/settings` | `Settings` | Up to 32 named connection profiles (`baseUrl` and `agentBaseUrl`) with per-profile memory-only server and agent tokens and connection tests. Theme, Local or UTC timestamps, and the global poll interval. | [Settings](/guide/settings) |

`/settings` is shared across all page families.

### Database panels {#database-panels}

| Panel | Detail |
| --- | --- |
| Browse | DB metadata, table list, schema, indexes, and DDL |
| Data grid | Sortable and filterable, with a row and cell detail drawer |
| CSV export | Streamed in 64 KiB slabs |
| SQL runner | Read-only `SELECT`, `WITH`, `EXPLAIN`, `VALUES`, and `PRAGMA`, capped at 500 rows |
| SQL runner tools | History, `EXPLAIN`, and CSV or JSON export |

### MCP reference content {#mcp-reference-content}

| Item | Detail |
| --- | --- |
| Transports | stdio, and opt-in Streamable HTTP (`BUNQUEUE_MCP_TRANSPORT=http`) |
| Safety and profile flags | `BUNQUEUE_MCP_CONFIRM=destructive`, `BUNQUEUE_MCP_PROFILE=agent`, `BUNQUEUE_MCP_WORKFLOW_DB`, `bunqueue-mcp --doctor --json` |
| Inventory | All 79 default tools in 12 categories, the opt-in Workflow and Dynamic toolset tools, 5 resources, and 3 prompts |

## Classic pages

The eleven off-nav Classic routes (`Overview`, `Queues`, `QueueDetail`, `Jobs`, `Dlq`, `Cron`, `Metrics`, `Workers`, `Logs`, `Usage`, `S3Backup`) use `lib/api.ts`. They stay aligned with live response shapes for regression safety. New work lands on Pro pages. [Classic Pages](/guide/classic) describes each one.
