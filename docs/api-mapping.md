---
title: API mapping
description: "Every Bunqueue HTTP and control-agent endpoint the dashboard drives, verified response-shape gotchas, strict error handling, and job-action safety gates."
---

# API mapping & shape gotchas

The `bq` client (`src/lib/bq.ts`) and local control agent target **Bunqueue** (default MCP inventory **79 tools** plus opt-in Workflow and Dynamic toolsets). Every envelope, field name, and safety gate below is verified against the pinned Bunqueue runtime in `package.json`.

## Bunqueue compatibility boundary

The dashboard exposes the operational surface of Bunqueue:

- Enqueue and scheduling support full `RepeatOptions` (`every` or `pattern`, `limit`, `tz`, `startDate`, `endDate`, `immediately`, `offset`, `jobId`), structured `backoff.maxDelay`, `dedup` (`ttl`, `extend`, `replace`), `stallTimeout`, `stackTraceLimit`, group admission (`groupMaxSize`), grouped priority (`0-2,097,151`), and cron options (`jobName`, `timezone`, `priority`, `maxLimit`, `dedup`, `jobOptions`).
- Queue and job visibility cover per-queue connected workers (`GET /queues/:q/workers`), per-queue priority buckets (`GET /queues/:q/priority-counts`), synchronous job completion wait (`POST /jobs/:id/wait`), `progressMessage` on progress updates, SQLite `extended_options` restoration on `/jobs/list`, and completed-history retention in Server Control.
- Operations include zero-downtime `SIGHUP` TLS certificate reload (`POST /control/reload-tls`), native TCP TLS on all SDK bridges, and automatic SQLite and PostgreSQL schema migrations. Upgrade all PostgreSQL members sharing a namespace together, and take a SQLite backup before the first upgraded start (migrations cannot be downgraded safely).

::: info Library-only contracts
Worker batch processors, processor `AbortSignal`, Observable results, and the `QueuePro`/`WorkerPro`/`QueueEventsPro` aliases are in-process library contracts rather than remote operator commands. The dashboard displays the jobs, workers, events, and results they produce over the standard Bunqueue server API.
:::

## Response-shape gotchas

Several Bunqueue HTTP endpoints use different envelopes or field names than typical BullMQ wrappers:

| Endpoint | Response envelope | Key notes |
| --- | --- | --- |
| `GET /storage` | `{ ok, data: { diskFull, error, since } }` | Wrapped in `data`; no filesystem `path` field. |
| `GET /webhooks` | `{ ok, data: { webhooks[], stats } }` | Wrapped in `data`. |
| `GET /workers` | `{ ok, data: { workers[], stats } }` | Wrapped in `data`; malformed rows are quarantined client-side instead of failing the view. |
| `GET /ping` | `{ ok, data: { pong, time } }` | Wrapped in `data`. |
| `GET /health` | `{ ok, status, version, uptime, queues, connections, memory, storage? }` | Flat. `ok` is a health flag; disk-full returns HTTP `503` with a structured degraded payload that both clients accept as diagnostic data. |
| `GET /ready` | Readiness JSON | Accepts HTTP `503` as diagnostic data (`strict: false`). |
| `GET /queues/:q/dlq` | `{ ok, entries[], total }` | Flat (no `data` wrapper). |
| `GET /queues/:q/dlq/stats` | `{ ok, stats }` | Flat. |
| `GET /queues/:q/counts` | `{ ok, counts }` | Flat. |
| `GET /queues/:q/workers` | `{ ok, workers[] }` | Flat. Per-queue connected worker inventory. |
| `GET /queues/:q/priority-counts` | `{ ok, queue, counts }` | Flat. Priority-bucket distribution for the queue. |
| `GET /crons` | `{ ok, crons[] }` | Flat. |
| `GET /queues/summary` | `[{ name, paused, counts: { waiting, active, completed, failed, delayed } }]` | Bare JSON array with no `{ ok }` wrapper. Fetches every queue's counts in one round trip. |

### Payload details

- Each DLQ entry has shape `{ job, enteredAt, reason, error, attempts[] }`. There is no top-level `id` or `name`; both `bq` and `api` read `entry.job.id` and treat `attempts` as an array.
- Jobs have a first-class `name` (separate from user `data`) and use `startedAt` and `completedAt` (not `processedOn` or `finishedOn`). Duration is `completedAt - startedAt`. Direct and list reads embed terminal `returnvalue` and `failedReason`; `GET /jobs/:id/result` remains available as fallback.
- Job `timeline` (`Array<{ state, timestamp, worker?, error?, attempt? }>`) records state transitions and is persisted to SQLite as a packed blob capped at 20 entries (`MAX_TIMELINE_ENTRIES`) across active, completed, and DLQ jobs.
- `backoffConfig` is `{ type: 'fixed' | 'exponential', delay, maxDelay? } | null`. A `null` value means the job uses the plain numeric `backoff` field with the server's default exponential jitter strategy (`backoff * 2^attemptsMade`, +/-50%, capped at 1 h). Bunqueue decodes SQLite `extended_options` on `/jobs/list`, restoring `backoffConfig`, `repeat`, `stallTimeout`, `stackTraceLimit`, and deduplication fields on list rows as well as `GET /jobs/:id`.
- `delay` is relative milliseconds, timestamps are epoch milliseconds, `stats.uptime` is milliseconds, and `health.uptime` is seconds.

## Strict `{ ok: false }` mode

Mutating Bunqueue endpoints can return HTTP `200` with `{ ok: false, error }` on logical failure (for example, promoting a non-delayed job or rate-limiting an unknown queue).

`bq`'s transport (`src/lib/bq/transport.ts`) throws a `BqError` on both non-2xx status codes and parsed `{ ok: false }` bodies. Four endpoints intentionally pass `strict: false`:

- `bq.health()` and `bq.ready()` accept HTTP `503` and `{ ok: false }` so degraded or unready states render diagnostic details instead of throwing.
- `bq.storage()` uses `ok` to represent storage health.
- `bq.waitForJob()` returns `{ ok: false, completed: false }` on wait timeout rather than a transport error.

`src/lib/api.ts` implements the same logical `{ ok: false }` check with `strict: false` on health and storage reads.

## Job action gating {#job-action-gating}

Upstream endpoint availability does not equal dashboard authorization. `shared/flowOperationPolicy.ts::actionGates(state)` (re-exported via `src/lib/jobActions.ts`) is the single policy shared by `JobInspector` and `JobsPro`:

| Action | Upstream endpoint | Upstream scope | Dashboard exposure |
| --- | --- | --- | --- |
| Promote | `POST /jobs/:id/promote` | Delayed only | Delayed only. |
| Priority / Delay | `PUT /jobs/:id/priority` · `PUT /jobs/:id/delay` | Queue-resident jobs | Waiting, delayed, or prioritized only (not `waiting-children`). |
| Edit data | `PUT /jobs/:id/data` | Replaces full payload (10 MiB UTF-8 cap) | Waiting, delayed, or prioritized non-Flow jobs only. Rejects broker-owned flow metadata keys (`__parentId`, `__parentQueue`, `__childrenIds`, `__flowParentId`, `__flowParentIds`). |
| Progress | `POST /jobs/:id/progress` | Active jobs | Active only (`{ progress, message? }`, non-transitioning). |
| Wait | `POST /jobs/:id/wait` | Non-terminal jobs | Waiting, prioritized, active, delayed, waiting-children, or paused (cancellable 15 s UI wait). |
| Cancel | `DELETE /jobs/:id` | Queue-resident jobs | Never. Cannot atomically protect reverse flow dependencies. |
| Discard (to DLQ) | `POST /jobs/:id/discard` | Queue or active | Never. Lacks state precondition and terminal flow-failure resolution. |
| Retry active | `POST /jobs/:id/move-to-wait` | Active only | Never. Cannot stop the still-running worker; risks duplicate side effects. |
| Retry from DLQ | `POST /queues/:q/dlq/retry` | Failed / DLQ | Never. Separate GET + POST has no atomic job-generation, state, or topology precondition (ID-reuse TOCTOU). |
| Requeue completed | `POST /queues/:q/retry-completed` | Completed only | Never. Upstream `retryCompleted` does not rebuild dependency registration or flow order. |

## HTTP server endpoints & request bodies

### Jobs & enqueue

| Action | Method · Path | Request body & client guarantees |
| --- | --- | --- |
| Add single job | `POST /queues/:q/jobs` | `{ name?, data, priority?, delay?, maxAttempts?, backoff?, timeout?, jobId?, removeOnComplete?, removeOnFail?, durable?, ttl?, uniqueKey?, lifo?, tags?, groupId?, dependsOn?, repeat? }` -> `{ ok, id }`. Supports full `RepeatOptions` (`every` or `pattern`, `limit`, `tz`, `startDate`, `endDate`, `immediately`, `offset`, `jobId`; rejects `repeat` combined with `jobId`/`customId` or `dependsOn`) and `backoff` (`number` or `{ type, delay, maxDelay? }`). Auto-routes to `/jobs/bulk` whenever `groupMaxSize`, `stallTimeout`, `stackTraceLimit`, or `dedup` (`{ ttl?, extend?, replace? }`) is set so upstream single-add cannot silently drop them. Validates and sends one captured JSON string so mutable getters or `toJSON()` cannot change fields after preflight. |
| Add bulk jobs | `POST /queues/:q/jobs/bulk` | `{ jobs: JobInput[] }` -> `{ ok, ids }`. Translates dashboard `jobId` to `customId`. Preserves all single-add fields plus `groupMaxSize`, grouped priority (`0-2,097,151`), `stallTimeout`, `dedup`, `stackTraceLimit`, and `timestamp`. Rejects flow-topology fields (`parentId`, `childrenIds`, 4 failure flags) and inert compatibility fields (`keepLogs`, `sizeLimit`, `debounceId`, `debounceTtl`). Incrementally validates and sends one captured JSON envelope capped at 10,000 jobs and 64 MiB UTF-8. |
| Read job / custom ID | `GET /jobs/:id` · `GET /jobs/custom/:customId` | Returns `{ ok, job }`. |
| Update data | `PUT /jobs/:id/data` | `{ data }` (10 MiB UTF-8 cap; rejects flow metadata keys). |
| Change priority / delay | `PUT /jobs/:id/priority` · `PUT /jobs/:id/delay` | `{ priority, lifo? }` · `{ delay }` (ms). |
| Promote / Fail | `POST /jobs/:id/promote` · `POST /jobs/:id/fail` | Empty / `{ error?, unrecoverable?, stack? }`. |
| Progress | `POST /jobs/:id/progress` | `{ progress, message? }` (`progressMessage`, optional up to 512 chars in UI). |
| Wait for completion | `POST /jobs/:id/wait` | `{ timeout }` (`0-600,000` ms; UI uses `15,000` ms; client HTTP timeout `max(timeout + 5s, 20s)`). Returns `{ ok, completed, result?, error? }`. |
| Job logs | `GET / POST / DELETE /jobs/:id/logs` | Read logs, append `{ message, level? }`, or clear logs. |
| Benchmark pull / ack | `POST /queues/:q/jobs/pull-batch` · `POST /jobs/ack-batch` | Passes explicit per-run `owner`, requires one non-empty lease `token` per returned job, and forwards those tokens to `ack-batch` and pre-ACK compensation (portable across SQLite and PostgreSQL brokers). |

### Queues, crons, webhooks, workers & diagnostics

| Action | Method · Path | Contract & constraints |
| --- | --- | --- |
| Queue inspection | `GET /queues/summary`, `/dashboard/queues`, `/dashboard/queues/:q`, `/queues/:q/counts`, `/queues/:q/workers`, `/queues/:q/priority-counts`, `/queues/:q/jobs/list` | Non-claiming reads (`GET /queues/:q/jobs` claims work and is never called by discovery). |
| Queue pause / resume / promote | `POST /queues/:q/pause`, `resume`, `promote-jobs` | Promote accepts `{ count? }` -> `{ ok, count }`. |
| Rate limit & concurrency | `PUT / DELETE /queues/:q/rate-limit`, `concurrency` | `{ limit, duration?, ttl? }` and `{ concurrency }`. Write-only over HTTP; live readback uses the Queue SDK bridge below. |
| Stall & DLQ policy | `GET / PUT /queues/:q/stall-config`, `dlq-config` | Stall: `{ config: { enabled, stallInterval, maxStalls, gracePeriod } }`. DLQ: dashboard saves omit `maxAge` and `maxEntries` (display-only) and reject enabling `autoRetry: true`. |
| Fail-closed queue routes | `POST /queues/:q/{clean,drain,obliterate,retry-completed,dlq/retry,dlq/purge}` | Documented upstream routes, deliberately disabled in operator UIs (session-owned Benchmark cleanup is the only `clean` caller). |
| Crons | `GET / POST /crons`, `GET / DELETE /crons/:name` | Last-writer-wins upsert `{ name, jobName?, queue, data?, schedule? \| repeatEvery?, priority?, timezone?, maxLimit?, uniqueKey?, preventOverlap?, skipIfNoWorker?, immediately?, skipMissedOnRestart?, dedup?, jobOptions? }`. `jobName` defaults to `"default"`. |
| Webhooks | `GET / POST /webhooks`, `PUT /webhooks/:id/enabled`, `DELETE /webhooks/:id` | `{ url, events[], queue?, secret? }`; events in `job.{pushed,started,completed,failed,progress}`. |
| Workers | `GET /workers`, `DELETE /workers/:id` | Confirmed registry-only cleanup allowed only for stale workers reporting zero active jobs. |
| Diagnostics & metrics | `GET /health`, `/healthz`, `/live`, `/ready`, `/storage`, `/stats`, `/metrics`, `/ping`, `/heapstats`, `/prometheus`, `POST /gc` | Independent health, readiness, GC, heap, and Prometheus exposition endpoints. |

## Control agent & SDK bridge endpoints

### Lifecycle, TLS & Fleet

Process control routes are `GET /control/status`, `GET /control/logs`, `GET / PUT /control/config`, and `POST /control/{start,stop,restart,reload-tls}`. `POST /control/reload-tls` triggers zero-downtime `SIGHUP` certificate reload on POSIX when both `TLS_CERT_FILE` and `TLS_KEY_FILE` are configured.

`/fleet` captures each profile's `{ baseUrl, token, agentBaseUrl, agentToken }` and issues independent `GET /health` and `GET /control/status` calls per node without mutating active state. `GET /control/status` reports `storageMode`, `postgresNamespace`, and a credential-free `postgresTarget` (`host:port/database`) for exact topology grouping.

### FlowProducer & Flow Job (`/flows/*`)

| Agent endpoint | Contract |
| --- | --- |
| `POST /flows/create?target=` | `add`, `addBulk`, `addChain`, `addBulkThen`, or `addTree` via official `FlowProducer`. |
| `GET /flows/tree?id=&queueName=&depth=&maxChildren=&target=` | Official `FlowProducer.getFlow` snapshot. |
| `POST /flows/results?target=` | `getParentResult` or `getParentResults`. |
| `GET /flows/jobs/:id/:op?queueName=&target=` | 14 read inspections: state predicates (`getState`, `isWaiting`, `isActive`, `isDelayed`, `isCompleted`, `isFailed`, `isWaitingChildren`), `toJSON`, `asJSON`, `getChildrenValues`, `getDependenciesCount`, `getFailedChildrenValues`, `getIgnoredChildrenFailures`, and `getDependencies` with optional cursor/count pagination (`processedCursor`, `processedCount` <= 1000, `unprocessedCursor`, `unprocessedCount` <= 1000). |
| `GET /flows/jobs/:id/waitUntilFinished?queueName=&target=&ttl=` | Bounded `1-60,000` ms completion wait (`commandTimeout = ttl + 5,000` ms), aborted cleanly on client disconnect or agent `shutdownSignal`. |
| `POST /flows/jobs/:id/:op?queueName=&target=` | Safe mutations (`updateProgress`, `log`, `clearLogs`, `changeDelay`, `changePriority`, `promote`, `removeChildDependency`, `removeDeduplicationKey`). `updateData`, `retry`, `remove`, and `removeUnprocessedChildren` are rejected at UI, route, and service layers. Numeric `updateProgress` preserves optional message; object values serialize after strict depth/prototype/64 KiB validation (`progress: 0` plus serialized message). |

### Workflow Engine (`/workflows/*`)

| Agent endpoint | Contract |
| --- | --- |
| `GET /workflows/stats` · `GET /workflows` · `GET /workflows/:id` | Read-only SQLite + MessagePack execution observer (`kind=active\|archive`, list capped at 100 rows). |
| `GET /workflows/runtime?target=` | Read-only handler/module readiness (never imports modules or opens an Engine). |
| `POST /workflows/runtime/{initialize,reload}?target=` | Idempotent Engine initialization or explicit reload from `BUNQUEUE_WORKFLOW_MODULE`. |
| `POST /workflows/{start,recover,archive,cleanup}?target=` | Official `Engine.start`, orphan recovery, and terminal-only (`completed`/`failed`) age-bounded archive/cleanup. |
| `POST /workflows/:id/{signal,resume-compensation,abandon-compensation}?target=` | Durable signal delivery and saga compensation control. |

### Queue SDK (`/queue-operations/*`)

| Agent endpoint | Official Bunqueue `Queue` methods |
| --- | --- |
| `GET /queue-operations/:q/limits?target=&maxJobs=` | `getGlobalRateLimit`, `getGlobalConcurrency`, `getRateLimitTtl`, `isMaxed` |
| `GET /queue-operations/:q/groups?target=&groupId=&maxJobs=&maxCount=&start=&end=` | `getGroupJobsCount`, `getGroupsJobsCount`, `getGroupActiveCount`, `getGroupRateLimit`, `getGroupRateLimitTtl`, `getGroupConcurrency`, `isGroupPaused`, `getGroupJobs` (<= 100 entries), `getCountsPerPriorityForGroup` |
| `POST /queue-operations/:q/groups/{pause,resume,rate-limit,rate-limit/remove,concurrency,concurrency/remove}?target=` | Group pause/resume and positive safe-integer rate/concurrency management |
| `GET / POST /queue-operations/:q/deduplication[/remove]?target=` | `getDeduplicationJobId`, confirmed `removeDeduplicationKey` |
| `GET /queue-operations/:q/metrics?target=&type=&start=&end=` | Paged `getMetrics` (`completed` or `failed`; indices <= 100,000, explicit spans <= 10,080, legacy `end=-1` accepted). `/metrics/history` queries `0..59` (1 h), `0..1439` (24 h), and `0..10079` (7 d), anchored at `floor(meta.prevTS / 60000) * 60000`. |
| `POST /queue-operations/:q/events/trim?target=` | Confirmed bounded `trimEvents` (does not delete metric buckets). |

Unexposed SDK methods (`removeDlqJob`, worker-lease transitions `extendJobLock`/`moveJobTo*`, process-local `discard`, `forward`) are intentionally excluded; see [Known issues](known-issues.md).

### Native discovery, monitoring & S3 backup

- Discovery (`/search`, `/failures`) uses immutable captured-profile `bq` reads against `GET /dashboard/queues`, `GET /queues/:q/jobs/list`, `GET /queues/:q/dlq`, and `GET /jobs/:id` without switching the active profile during scans. See [Native operations](guide/native-operations.md).
- Monitoring (`/monitoring`) generates external Prometheus scrape and alert configs targeting `GET /prometheus` and links to server-native Webhooks.
- S3 Backup (`/backup/*`) provides `GET /backup/{status,list}`, `POST /backup/configure` (whitelisted `S3_*` keys only), `POST /backup/now`, and `POST /backup/restore` (stopped-server lease plus `{ key, database }` snapshot verification).

## Live SSE stream

`GET /events` (or `/events/queues/:q`) streams Server-Sent Events:

- The initial handshake frame sends `retry: 3000` and `data: {"connected":true,"clientId":...}` with no `event:` line, so it parses under the SSE default event name `"message"`.
- Event frames include `job:pushed`, `job:active`, `job:completed`, `job:failed`, `job:progress`, plus `queue:counts`, `stats:snapshot`, and `health:status`. Lifecycle SSE payloads carry `queue`, `jobId`, `timestamp`, and optional `error`, `progress`, `prev`, and `delay` (not the first-class job name).
- `src/lib/sse.ts` requires `Content-Type: text/event-stream` so an HTML or JSON proxy fallback fails cleanly instead of looping silently.

## Authentication

When Bunqueue enables `AUTH_TOKENS`, enter the token in Settings (held in browser memory for the current session). Both `bq`/`api` and the fetch-based SSE reader attach `Authorization: Bearer <token>`. Never place tokens in `VITE_*` variables because they compile into public client bundles.

In remote or reverse-proxied all-in-one deployments, the server proxy requires `BUNQUEUE_TOKEN` on every `/api/*` request and forwards `Authorization` unchanged upstream. If the broker also enables `AUTH_TOKENS`, it must accept that same token.
