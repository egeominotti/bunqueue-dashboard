---
title: API mapping
description: Look up every Bunqueue HTTP and control agent endpoint the dashboard calls, with response shapes, strict error handling, and job action gates.
---

# API mapping & shape gotchas

This reference lists every Bunqueue HTTP and control agent endpoint the dashboard calls, with the envelope, field names, and safety gate of each one.

Every contract is verified against the Bunqueue runtime pinned in `package.json`. The `bq` client lives in `src/lib/bq.ts`. The default MCP inventory is 79 tools, plus the opt-in Workflow and Dynamic toolsets.

## Compatibility boundary

| Area | What the dashboard exposes |
| --- | --- |
| Enqueue and scheduling | Full `RepeatOptions` (`every` or `pattern`, `limit`, `tz`, `startDate`, `endDate`, `immediately`, `offset`, `jobId`), job `weight`, structured `backoff` (`type`, `delay`, `maxDelay?`, `jitter?`), `KeepJobs` retention (`removeOnComplete`, `removeOnFail`), and `dedup` (`ttl`, `extend`, `replace`, `keepLastIfActive`) |
| Enqueue limits | `stallTimeout`, `stackTraceLimit`, group admission (`groupMaxSize`), and grouped priority (`0-2,097,151`) |
| Cron options | `jobName`, `timezone`, `priority`, `maxLimit`, `dedup` (including `keepLastIfActive`), `jobOptions` (including `backoff.jitter`) |
| Queue visibility | Per-queue connected workers (`GET /queues/:q/workers`), priority buckets (`GET /queues/:q/priority-counts`), and server-side list direction (`GET /queues/:q/jobs/list?asc=true\|false`) |
| Job visibility | Live job output streaming (`GET /jobs/:id/stream`), worker attribution (`processedBy`), synchronous completion wait (`POST /jobs/:id/wait`), `progressMessage`, and SQLite `extended_options` restoration on `/jobs/list` |
| Retention | Completed-history retention in Server Control |
| Operations | Zero-downtime `SIGHUP` TLS certificate reload (`POST /control/reload-tls`), native TCP TLS on all SDK bridges, and automatic SQLite and PostgreSQL schema migrations |

::: warning Schema migrations cannot be downgraded safely
Upgrade all PostgreSQL members that share a namespace together. Take a SQLite backup before the first upgraded start.
:::

Library-only contracts are not remote operator commands: Worker batch processors, the processor `AbortSignal`, Observable results, and the `QueuePro`, `WorkerPro`, and `QueueEventsPro` aliases. The dashboard shows the jobs, workers, events, and results they produce through the standard Bunqueue server API.

## Response shapes

Several Bunqueue HTTP endpoints use a different envelope or field names than typical BullMQ wrappers.

| Endpoint | Response envelope | Notes |
| --- | --- | --- |
| `GET /storage` | `{ ok, data: { diskFull, error, since } }` | Wrapped in `data`. No filesystem `path` field. |
| `GET /webhooks` | `{ ok, data: { webhooks[], stats } }` | Wrapped in `data`. |
| `GET /workers` | `{ ok, data: { workers[], stats } }` | Wrapped in `data`. Malformed rows are quarantined client-side instead of failing the view. |
| `GET /ping` | `{ ok, data: { pong, time } }` | Wrapped in `data`. |
| `GET /health` | `{ ok, status, version, uptime, queues, connections, memory, storage? }` | Flat. `ok` is a health flag, and disk-full returns HTTP `503` with a structured degraded payload that both clients accept as diagnostic data. |
| `GET /ready` | Readiness JSON | HTTP `503` is accepted as diagnostic data (`strict: false`). |
| `GET /queues/:q/dlq` | `{ ok, entries[], total }` | Flat, with no `data` wrapper. |
| `GET /queues/:q/dlq/stats` | `{ ok, stats }` | Flat. |
| `GET /queues/:q/counts` | `{ ok, counts }` | Flat. |
| `GET /queues/:q/workers` | `{ ok, workers[] }` | Flat. Connected worker inventory of one queue. |
| `GET /queues/:q/priority-counts` | `{ ok, queue, counts }` | Flat. Priority-bucket distribution of the queue. |
| `GET /jobs/:id/stream?mode=json` | `{ ok, data: { chunks[], closed, state?, result?, error?, truncated } }` | Wrapped in `data`. Without `mode=json`, streams SSE frames (`id: <seq>`, `event: <name>`, and terminal `event: done`). |
| `GET /crons` | `{ ok, crons[] }` | Flat. Each cron carries `data` and `jobOptions`, plus `startDate`, `endDate`, and `schedulerKey` when a `JobScheduler` set them. A cron past `endDate` reports `nextRun: 0`. |
| `GET /queues/summary` | `[{ name, paused, counts: { waiting, active, completed, failed, delayed } }]` | Bare JSON array with no `{ ok }` wrapper. Returns the counts of every queue in one round trip. |

### Payload details

| Payload | Contract |
| --- | --- |
| DLQ entry | `{ job, enteredAt, reason, error, attempts[] }`. There is no top-level `id` or `name`: `bq` and `api` read `entry.job.id` and treat `attempts` as an array. |
| Job name and times | `name` is first-class, separate from user `data`. Jobs use `startedAt` and `completedAt`, not `processedOn` or `finishedOn`. `processedBy` records the worker identifier when processed, and `weight` records cost units above `1`. |
| Job duration | `completedAt - startedAt` |
| Job result | Direct and list reads embed the terminal `returnvalue` and `failedReason`. For an active or retrying job, `returnvalue` holds the latest durable Observable checkpoint instead, and completion replaces it. `GET /jobs/:id/result` remains available as a fallback. |
| Job claims | `attemptsStarted` counts broker handoffs to a worker and appears after the first claim. `attempts` still counts failed attempts. `deferredFailure`, when set by the SDK, fails the job at its next claim without running it. |
| Job `timeline` | `Array<{ state, timestamp, worker?, error?, attempt? }>` of state transitions. Persisted to SQLite as a packed blob capped at 20 entries (`MAX_TIMELINE_ENTRIES`) across active, completed, and DLQ jobs. |
| `backoffConfig` | `{ type: string, delay, maxDelay?, jitter? } \| null` |
| `backoffConfig: null` | The job uses the plain numeric `backoff` field with the server's default exponential jitter: `backoff * 2^attemptsMade`, +/-50%, capped at 1 h. |
| `removeOnComplete`, `removeOnFail` | `boolean \| number \| { age?, count?, limit? }`, where `age` is seconds and `count` caps retained jobs. |
| `extended_options` | Bunqueue decodes SQLite `extended_options` on `/jobs/list` and on `GET /jobs/:id`. This restores `backoffConfig`, `repeat`, `stallTimeout`, `stackTraceLimit`, and the deduplication fields. |
| Units | `delay` is relative milliseconds, and timestamps are epoch milliseconds. `stats.uptime` is milliseconds and `health.uptime` is seconds. |

## Strict `{ ok: false }` mode

A mutating Bunqueue endpoint can return HTTP `200` with `{ ok: false, error }` on a logical failure, for example when you promote a non-delayed job or rate-limit an unknown queue.

The `bq` transport (`src/lib/bq/transport.ts`) throws a `BqError` on a non-2xx status code and on a parsed `{ ok: false }` body. Four calls pass `strict: false` on purpose.

| Call | Why it opts out |
| --- | --- |
| `bq.health()` | Accepts HTTP `503` and `{ ok: false }`, so a degraded state renders diagnostic details instead of throwing. |
| `bq.ready()` | Accepts HTTP `503` and `{ ok: false }`, so an unready state renders diagnostic details instead of throwing. |
| `bq.storage()` | `ok` represents storage health. |
| `bq.waitForJob()` | A wait timeout returns `{ ok: false, completed: false }`, not a transport error. |

`src/lib/api.ts` applies the same `{ ok: false }` check, with `strict: false` on its health, readiness, and storage reads.

## Job action gating {#job-action-gating}

An available upstream endpoint is not a dashboard authorization. `shared/flowOperationPolicy.ts::actionGates(state)`, re-exported by `src/lib/jobActions.ts`, is the single policy that `JobInspector` and `JobsPro` share.

| Action | Upstream endpoint | Upstream scope | Dashboard exposure |
| --- | --- | --- | --- |
| Promote | `POST /jobs/:id/promote` | Delayed only | Delayed only. |
| Priority, Delay | `PUT /jobs/:id/priority`, `PUT /jobs/:id/delay` | Queue-resident jobs | Waiting, delayed, or prioritized only, not `waiting-children`. |
| Edit data | `PUT /jobs/:id/data` | Replaces the full payload (10 MiB UTF-8 cap) | Waiting, delayed, or prioritized non-Flow jobs only. |
| Progress | `POST /jobs/:id/progress` | Active jobs | Active only (`{ progress, message? }`, non-transitioning). |
| Wait | `POST /jobs/:id/wait` | Non-terminal jobs | Waiting, prioritized, active, delayed, waiting-children, or paused. A cancellable 15 s UI wait. |
| Cancel | `DELETE /jobs/:id` | Queue-resident jobs | Never. It cannot atomically protect reverse flow dependencies. |
| Discard (to DLQ) | `POST /jobs/:id/discard` | Queue or active | Never. It lacks a state precondition and terminal flow-failure resolution. |
| Retry active | `POST /jobs/:id/move-to-wait` | Active only | Never. It cannot stop the worker that is still running, which risks duplicate side effects. |
| Retry from DLQ | `POST /queues/:q/dlq/retry` | Failed and DLQ | Never. A separate `GET` and `POST` has no atomic job-generation, state, or topology precondition (ID-reuse TOCTOU). |
| Requeue completed | `POST /queues/:q/retry-completed` | Completed only | Never. Upstream `retryCompleted` does not rebuild dependency registration or flow order. |

Edit data rejects the broker-owned flow metadata keys `__parentId`, `__parentQueue`, `__childrenIds`, `__flowParentId`, and `__flowParentIds`.

## Bunqueue HTTP endpoints

### Jobs and enqueue

| Action | Request | Body and guarantees |
| --- | --- | --- |
| Add single job | `POST /queues/:q/jobs` | Single-add body, returns `{ ok, id }`. See [Single add](#single-add). |
| Add bulk jobs | `POST /queues/:q/jobs/bulk` | `{ jobs: JobInput[] }`, returns `{ ok, ids }`. See [Bulk add](#bulk-add). |
| Read job | `GET /jobs/:id` | Returns `{ ok, job }`. |
| Read by custom ID | `GET /jobs/custom/:customId` | Returns `{ ok, job }`. |
| Update data | `PUT /jobs/:id/data` | `{ data }`. 10 MiB UTF-8 cap, and flow metadata keys are rejected. |
| Change priority | `PUT /jobs/:id/priority` | `{ priority, lifo? }` |
| Change delay | `PUT /jobs/:id/delay` | `{ delay }` in ms |
| Promote | `POST /jobs/:id/promote` | Empty body |
| Fail | `POST /jobs/:id/fail` | `{ error?, unrecoverable?, stack? }` |
| Progress | `POST /jobs/:id/progress` | `{ progress, message? }`. The message is the `progressMessage`, optional, up to 512 characters in the UI. |
| Wait for completion | `POST /jobs/:id/wait` | `{ timeout }` from `0` to `600,000` ms. Returns `{ ok, completed, result?, error? }`. |
| Job output stream | `GET /jobs/:id/stream` | `?mode=json` returns buffered chunks (`afterSeq?`). SSE mode streams live chunks and resumes from `Last-Event-ID`. |
| Job logs | `GET`, `POST`, `DELETE /jobs/:id/logs` | Read logs, append `{ message, level? }`, or clear logs. |
| Benchmark pull | `POST /queues/:q/jobs/pull-batch` | Passes an explicit per-run `owner` and requires one non-empty lease `token` per returned job. |
| Benchmark ack | `POST /jobs/ack-batch` | Forwards those tokens, also to pre-ACK compensation. Portable across SQLite and PostgreSQL brokers. |

The UI waits `15,000` ms for completion. The client HTTP timeout for that call is `max(timeout + 5s, 20s)`.

#### Single add {#single-add}

```text
{ name?, data, priority?, weight?, delay?, maxAttempts?, backoff?, timeout?,
  jobId?, removeOnComplete?, removeOnFail?, durable?, ttl?, uniqueKey?, lifo?,
  tags?, groupId?, dependsOn?, repeat? }
```

| Rule | Detail |
| --- | --- |
| `repeat` | Full `RepeatOptions`: `every` or `pattern`, `limit`, `tz`, `startDate`, `endDate`, `immediately`, `offset`, `jobId`. |
| `repeat` conflicts | Rejected when combined with `jobId`, `customId`, or `dependsOn`. |
| `weight` | Positive safe integer (`>= 1`) representing job cost units. |
| `backoff` | A `number` or `{ type, delay, maxDelay?, jitter? }` (`jitter` from `0` to `1`). |
| `removeOnComplete`, `removeOnFail` | `boolean`, integer `>= -1`, or `{ age?, count?, limit? }`. |
| Auto-routing | The request goes to `/jobs/bulk` whenever `groupMaxSize`, `stallTimeout`, `stackTraceLimit`, or `dedup` (`{ ttl?, extend?, replace?, keepLastIfActive? }`) is set. Upstream single-add would silently drop them. |
| Capture | The client validates and sends one captured JSON string, so a mutable getter or `toJSON()` cannot change a field after preflight. |

#### Bulk add {#bulk-add}

| Rule | Detail |
| --- | --- |
| ID field | The dashboard `jobId` is translated to `customId`. |
| Preserved fields | All single-add fields, plus `groupMaxSize`, grouped priority (`0-2,097,151`), `stallTimeout`, `dedup`, `stackTraceLimit`, and `timestamp`. |
| Rejected flow-topology fields | `parentId`, `childrenIds`, and the 4 failure flags. |
| Rejected inert compatibility fields | `keepLogs`, `sizeLimit`, `debounceId`, `debounceTtl`. |
| Caps | The client validates incrementally and sends one captured JSON envelope, capped at 10,000 jobs and 64 MiB UTF-8. |

### Queues, crons, webhooks, workers, and diagnostics

| Action | Request | Contract and constraints |
| --- | --- | --- |
| Queue inspection | `GET /queues/summary`, `/dashboard/queues`, `/dashboard/queues/:q`, `/queues/:q/counts`, `/queues/:q/workers`, `/queues/:q/priority-counts`, `/queues/:q/jobs/list` | Non-claiming reads. `GET /queues/:q/jobs` claims work and is never called by discovery. |
| Queue pause, resume, promote | `POST /queues/:q/pause`, `resume`, `promote-jobs` | Promote accepts `{ count? }` and returns `{ ok, count }`. |
| Rate limit and concurrency | `PUT`, `DELETE /queues/:q/rate-limit`, `concurrency` | `{ limit, duration?, ttl? }` (`ttl` in ms) and `{ concurrency, ttlSeconds? }` (`ttlSeconds` in seconds). Write-only over HTTP: live readback uses the Queue SDK bridge. |
| Stall policy | `GET`, `PUT /queues/:q/stall-config` | `{ config: { enabled, stallInterval, maxStalls, gracePeriod } }` |
| DLQ policy | `GET`, `PUT /queues/:q/dlq-config` | Dashboard saves omit `maxAge` and `maxEntries` (display-only) and reject `autoRetry: true`. |
| Fail-closed queue routes | `POST /queues/:q/{clean,drain,obliterate,retry-completed,dlq/retry,dlq/purge}` | Documented upstream, deliberately disabled in operator UIs. Session-owned Benchmark cleanup is the only `clean` caller. |
| Crons | `GET`, `POST /crons`, `GET`, `DELETE /crons/:name` | Last-writer-wins upsert of the [cron body](#cron-body). `jobName` defaults to `"default"`. `POST /crons` does not forward `startDate`, `endDate`, or `schedulerKey`, so windows and keys come only from the SDK. |
| Webhooks | `GET`, `POST /webhooks`, `PUT /webhooks/:id/enabled`, `DELETE /webhooks/:id` | `{ url, events[], queue?, secret? }`, with events in `job.{pushed,started,completed,failed,progress}`. |
| Workers | `GET /workers`, `DELETE /workers/:id` | Confirmed, registry-only cleanup. Allowed only for stale workers that report zero active jobs. |
| Diagnostics and metrics | `GET /health`, `/healthz`, `/live`, `/ready`, `/storage`, `/stats`, `/metrics`, `/ping`, `/heapstats`, `/prometheus`, `POST /gc` | Independent health, readiness, GC, heap, and Prometheus exposition endpoints. |

#### Cron body {#cron-body}

```text
{ name, jobName?, queue, data?, schedule? | repeatEvery?, priority?, timezone?,
  maxLimit?, uniqueKey?, preventOverlap?, skipIfNoWorker?, immediately?,
  skipMissedOnRestart?, dedup?, jobOptions? }
```

## Control agent endpoints

### Lifecycle, TLS, and Fleet

| Request | Contract |
| --- | --- |
| `GET /control/status` | Process status. Reports `storageMode`, `postgresNamespace`, and a credential-free `postgresTarget` (`host:port/database`) for exact topology grouping. |
| `GET /control/logs` | Process log lines. |
| `GET`, `PUT /control/config` | Read or save the server config. |
| `POST /control/{start,stop,restart}` | Process control. |
| `POST /control/reload-tls` | Zero-downtime `SIGHUP` certificate reload, on POSIX, when both `TLS_CERT_FILE` and `TLS_KEY_FILE` are configured. |

`/fleet` captures `{ baseUrl, token, agentBaseUrl, agentToken }` for each profile. It issues independent `GET /health` and `GET /control/status` calls per node and never mutates the active state.

### FlowProducer and Flow Job (`/flows/*`)

| Agent endpoint | Contract |
| --- | --- |
| `POST /flows/create?target=` | `add`, `addBulk`, `addChain`, `addBulkThen`, or `addTree` through the official `FlowProducer`. |
| `GET /flows/tree?id=&queueName=&depth=&maxChildren=&target=` | Official `FlowProducer.getFlow` snapshot. |
| `POST /flows/results?target=` | `getParentResult` or `getParentResults`. |
| `GET /flows/jobs/:id/:op?queueName=&target=` | 14 read inspections. See [Flow Job operations](#flow-job-operations). |
| `GET /flows/jobs/:id/waitUntilFinished?queueName=&target=&ttl=` | Bounded completion wait of `1-60,000` ms (`commandTimeout = ttl + 5,000` ms). Aborted cleanly on client disconnect or agent `shutdownSignal`. |
| `POST /flows/jobs/:id/:op?queueName=&target=` | Safe mutations only. See [Flow Job operations](#flow-job-operations). |

#### Flow Job operations {#flow-job-operations}

| Group | Operations |
| --- | --- |
| State predicates | `getState`, `isWaiting`, `isActive`, `isDelayed`, `isCompleted`, `isFailed`, `isWaitingChildren` |
| Other inspections | `toJSON`, `asJSON`, `getChildrenValues`, `getDependenciesCount`, `getFailedChildrenValues`, `getIgnoredChildrenFailures`, `getDependencies` |
| `getDependencies` pagination | Optional `processedCursor`, `processedCount` (at most 1000), `unprocessedCursor`, `unprocessedCount` (at most 1000) |
| Safe mutations | `updateProgress`, `log`, `clearLogs`, `changeDelay`, `changePriority`, `promote`, `removeChildDependency`, `removeDeduplicationKey` |
| Rejected mutations | `updateData`, `retry`, `remove`, and `removeUnprocessedChildren`, at the UI, route, and service layers |
| `updateProgress` values | A numeric value keeps its optional message. An object value is serialized after strict depth, prototype, and 64 KiB validation (`progress: 0` plus the serialized message). |

### Workflow Engine (`/workflows/*`)

| Agent endpoint | Contract |
| --- | --- |
| `GET /workflows/stats`, `GET /workflows`, `GET /workflows/:id` | Read-only SQLite and MessagePack execution observer (`kind=active\|archive`, list capped at 100 rows). |
| `GET /workflows/runtime?target=` | Read-only handler and module readiness. Never imports a module or opens an Engine. |
| `GET /workflows/runtime/health?target=` | Official `Engine.getHealth`. Needs the managed server running. |
| `POST /workflows/runtime/{initialize,reload}?target=` | Idempotent Engine initialization, or explicit reload from `BUNQUEUE_WORKFLOW_MODULE`. |
| `POST /workflows/{start,recover,archive,cleanup}?target=` | Official `Engine.start`, orphan recovery, and age-bounded archive and cleanup of terminal executions only (`completed`, `failed`, `cancelled`). |
| `POST /workflows/:id/{signal,resume-compensation,abandon-compensation}?target=` | Durable signal delivery and saga compensation control. |
| `POST /workflows/:id/cancel?target=` | Official `Engine.cancel`, with an optional `{ reason?, compensate? }` body. `reason` holds up to 512 characters. |

### Queue SDK (`/queue-operations/*`)

| Agent endpoint | Official Bunqueue `Queue` methods |
| --- | --- |
| `GET /queue-operations/:q/limits?target=&maxJobs=` | `getGlobalRateLimit`, `getGlobalConcurrency`, `getRateLimitTtl`, `isMaxed` |
| `GET /queue-operations/:q/groups?target=&groupId=&maxJobs=&maxCount=&start=&end=` | `getGroupStatus`, `getGroupMeta`, `getGroupJobsCount`, `getGroupsJobsCount`, `getGroupActiveCount`, `getGroupRateLimit`, `getGroupRateLimitTtl`, `getGroupConcurrency`, `isGroupPaused`, `getGroupJobs` (at most 100 entries), `getCountsPerPriorityForGroup` |
| `GET /queue-operations/:q/group-list?target=&status=&start=&end=` | `getGroupsCount`, `getGroupsCountByStatus`, and `getGroups` (or `getGroupsByStatus` when `status` is `waiting`, `limited`, `maxed`, or `paused`), at most 100 groups per page |
| `POST /queue-operations/:q/groups/{pause,resume,rate-limit,rate-limit/remove,concurrency,concurrency/remove}?target=` | Group pause and resume, and positive safe-integer rate and concurrency management. `concurrency` accepts an optional `ttlSeconds` (positive, at most one year). |
| `GET`, `POST /queue-operations/:q/deduplication[/remove]?target=` | `getDeduplicationJobId`, and confirmed `removeDeduplicationKey` |
| `GET /queue-operations/:q/metrics?target=&type=&start=&end=` | Paged `getMetrics` for `completed` or `failed` |
| `POST /queue-operations/:q/events/trim?target=` | Confirmed, bounded `trimEvents`. Does not delete metric buckets. |

| `metrics` limit | Value |
| --- | --- |
| Indices | At most 100,000 |
| Explicit spans | At most 10,080. The legacy `end=-1` is accepted. |
| `/metrics/history` ranges | `0..59` (1 h), `0..1439` (24 h), and `0..10079` (7 d) |
| Anchor | `floor(meta.prevTS / 60000) * 60000` |

These SDK methods are excluded on purpose: `removeDlqJob`, the worker-lease transitions `extendJobLock` and `moveJobTo*`, the process-local `discard`, and `forward`. [Known Issues](/known-issues) gives the reasons.

### Relay inspector (`/relay/*`)

Every route is `GET`, pinned by `target=`, and needs the managed server running. The agent sends raw TCP commands over one short `TcpConnectionPool` session per request. It never constructs a `Relay` client, because that registers a node with a lease and heartbeats.

| Agent endpoint | Bunqueue TCP command |
| --- | --- |
| `GET /relay?target=&start=&end=` | `RelayGetNamespaces`, then `RelayGetCounts` for each namespace on the page |
| `GET /relay/:ns/counts?target=` | `RelayGetCounts` |
| `GET /relay/:ns/nodes?target=&start=&end=` | `RelayGetNodes` |
| `GET /relay/:ns/subscriptions?target=&start=&end=&nodeId=\|pattern=` | `RelayGetSubscriptions`, with `filter: { nodeId }` or `filter: { pattern }` |
| `GET /relay/:ns/patterns?target=&start=&end=` | `RelayGetPatterns` |
| `GET /relay/:ns/retained?target=&start=&end=` | `RelayGetRetained` |
| `GET /relay/:ns/connections?target=&nodeId=` | `RelayGetNodeConnections` |

| Rule | Value |
| --- | --- |
| Broker reply | `{ ok: true, data: {...}, reqId }`. `{ ok: false, error, relayErrorCode? }` becomes HTTP `502`. |
| Range | Inclusive `start` and `end`, from `0` to `1000000`. Default `0..24`, at most 100 rows. |
| `hasMore` | The agent asks for `end + 1` and returns `page: { start, end, hasMore }`. |
| Namespace and `nodeId` | 1 to 256 characters, not blank, no control characters |
| `pattern` filter | Relay pattern grammar: dot segments, `*` for one segment, `>` only last |
| Retained `data` | Replaced by `preview` (first 1,024 characters), `bytes` (UTF-8 size), and `truncated` |
| Stopped server | HTTP `409` before any command is sent |

`RelayPublish`, `RelayDeleteRetained`, `RelaySweepNodes`, and every node lifecycle command are not exposed.

### Discovery, monitoring, and S3 backup

| Feature | Requests | Contract |
| --- | --- | --- |
| Discovery (`/search`, `/failures`) | `GET /dashboard/queues`, `GET /queues/:q/jobs/list`, `GET /queues/:q/dlq`, `GET /jobs/:id` | Immutable captured-profile `bq` reads. A scan never switches the active profile. |
| Monitoring (`/monitoring`) | `GET /prometheus` | Generates external Prometheus scrape and alert configs for this endpoint, and links to server-native Webhooks. |
| S3 backup status | `GET /backup/{status,list}` | Backup status and the object list. |
| S3 backup configure | `POST /backup/configure` | Whitelisted `S3_*` keys only. |
| S3 backup run | `POST /backup/now` | Runs a backup. |
| S3 backup restore | `POST /backup/restore` | Needs a stopped-server lease and `{ key, database }` snapshot verification. |

[Search, Failures & History](/guide/native-operations) covers the discovery screens.

## Live SSE stream

`GET /events`, or `/events/queues/:q`, streams Server-Sent Events.

| Topic | Contract |
| --- | --- |
| Handshake frame | Sends `retry: 3000` and `data: {"connected":true,"clientId":...}` with no `event:` line. It parses under the SSE default event name `"message"`. |
| Job events | `job:pushed`, `job:active`, `job:completed`, `job:failed`, `job:progress` |
| Other events | `queue:counts`, `stats:snapshot`, `health:status` |
| Lifecycle payload | `queue`, `jobId`, `timestamp`, and optional `error`, `progress`, `prev`, and `delay`. It does not carry the first-class job name. |
| Content type | `src/lib/sse.ts` requires `Content-Type: text/event-stream`, so an HTML or JSON proxy fallback fails cleanly instead of looping silently. |

## Authentication

| Case | Rule |
| --- | --- |
| Bunqueue with `AUTH_TOKENS` | Enter the token in Settings. It is held in browser memory for the current session. |
| Header | `bq`, `api`, and the fetch-based SSE reader attach `Authorization: Bearer <token>`. |
| `VITE_*` variables | Never place a token in one. They compile into the public client bundle. |
| Remote or reverse-proxied all-in-one server | The server proxy requires `BUNQUEUE_TOKEN` on every `/api/*` request and forwards `Authorization` unchanged upstream. |
| Browser `Origin` through a dashboard proxy | Bunqueue refuses a change whose `Origin` is neither its own host nor in `CORS_ALLOW_ORIGIN`. The all-in-one server checks the `Origin` itself and drops it upstream. The Docker image and `bun start` drop it only when it equals the requested host. |
| Broker with `AUTH_TOKENS` behind that proxy | The broker must accept the same token. |
