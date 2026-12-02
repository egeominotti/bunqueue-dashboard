---
title: API mapping
description: "Every bunqueue HTTP endpoint the dashboard drives, with verified request and response shapes and the job-action state table."
---

# API mapping & shape gotchas

The bundled client and default server target **2.9.23**. Its PostgreSQL schema is
**21** (SQLite remains **37**), and default MCP discovery exposes **79 tools**.
The historical endpoint notes below remain the baseline; current runtime tests
probe the real server version and exercise the installed, pinned package.

Flow payload replacement, retry, remove and removeUnprocessedChildren are now
rejected at the UI transport, agent route and service boundaries. Older endpoint
inventories below describe the SDK surface, not permission to execute those
mutations. Explicit dependency release remains available; promotion, priority
and delay are checked against the same state policy as ordinary jobs.

`bq` (`src/lib/bq.ts`) targets bunqueue's HTTP API. Shapes below were verified
against the exact [bunqueue v2.9.3 server release](https://github.com/egeominotti/bunqueue/releases/tag/v2.9.3)
(`3fbfde2`) and the installable 2.9.3 client; several differ from older dashboard assumptions.

## Bunqueue 2.9.3 compatibility boundary

The Dashboard exposes the 2.9.3 operational additions: group admission
(`maxSize`), group priority, group pause/resume, bounded group-job listing and
per-priority counts; completed-history retention is configurable from Server
Control. SQLite is migrated to schema 37 and PostgreSQL to schema 21 by the
upstream server. PostgreSQL members sharing a namespace must be upgraded as one
unit, and a SQLite backup must be taken before the first upgraded start because a
partially started migration cannot be downgraded safely.

Native Worker batches, processor `AbortSignal`, Observable processor results,
and the `QueuePro`/`WorkerPro`/`QueueEventsPro` aliases are application-library
contracts rather than remote operator commands. They need no separate Dashboard
transport; the Dashboard continues to display the jobs, workers, events and
results they produce through the same 2.9.3 server contracts.

## Fleet and connection profiles

`/fleet` does not use one mutable global request while iterating nodes. It
captures each profile's Bunqueue URL/token and paired agent URL/token, then
issues independent `GET /health` and `GET /control/status` probes. A failure on
one endpoint does not discard the other nodes. `POST /control/start|stop|restart`
is sent directly to the card's captured agent identity, even when that profile
is not the active Dashboard node.

The agent status exposes `storageMode`, `postgresNamespace`, and a
credential-free `postgresTarget` (`host:port/database`). Fleet groups only exact
target + namespace matches; usernames, passwords, URL query parameters, and
fragments never enter the response. Selecting a profile changes the server,
agent, and both token scopes as one connection generation.

## Workflow Engine

Workflow Engine is a Bunqueue client-library API, not part of the Bunqueue HTTP
server surface. The local control agent combines a read-only observability
adapter over the official SQLite store with a persistent official `Engine`:

| Agent endpoint | Contract |
| --- | --- |
| `GET /workflows/stats` | Active/archive totals, active state counts, and workflow names |
| `GET /workflows?kind=&workflowName=&state=&limit=&offset=` | Deterministic execution summaries, capped at 100 rows |
| `GET /workflows/:id?kind=active\|archive` | Decoded input, step records, resolved paths, signals, decisions, definition/rollback metadata |
| `GET /workflows/runtime?target=` | Module/handler readiness and registered workflow names |
| `POST /workflows/runtime/initialize?target=` | Initialize configured handlers idempotently; requires the agent token when configured |
| `POST /workflows/runtime/reload?target=` | Close and recreate the Engine from `BUNQUEUE_WORKFLOW_MODULE` |
| `POST /workflows/start?target=` | `{ workflowName, input }` → official `Engine.start` |
| `POST /workflows/:id/signal?target=` | `{ event, payload }` → official durable `Engine.signal` |
| `POST /workflows/recover?target=` | Official orphan recovery |
| `POST /workflows/:id/resume-compensation?target=` | Resume a stuck saga unwind |
| `POST /workflows/:id/abandon-compensation?target=` | Abandon the remaining unwind explicitly |
| `POST /workflows/archive?target=` | Archive bounded terminal states by age |
| `POST /workflows/cleanup?target=` | Permanently delete bounded terminal states by age |

The adapter uses the same structured-clone MessagePack codec as Bunqueue
2.9.3 and opens the configured `dataPath` read-only. The published 2.9.2 npm
package migrates from SQLite schema 35 and PostgreSQL schema 19; the current
2.9.23 target uses schema 37 and 21 respectively. Mutations never edit
SQLite: they execute on the live Engine loaded from an absolute application
module. Target pinning, stopped-server checks, bounded payloads, terminal-only
maintenance, serialization, and the agent auth/origin/host gates protect that
local control plane.

## FlowProducer and Flow Job methods

The Job Flows page keeps its portable HTTP DAG reader, and uses target-pinned
agent routes for the TCP-only Bunqueue client contracts:

| Agent endpoint | Contract |
| --- | --- |
| `POST /flows/create?target=` | `add`, `addBulk`, `addChain`, `addBulkThen`, or `addTree`; definitions are validated and committed by official `FlowProducer` |
| `GET /flows/tree?id=&queueName=&depth=&maxChildren=&target=` | Official `FlowProducer.getFlow` snapshot; the UI exposes both bounded traversal controls and tree/raw-JSON views |
| `POST /flows/results?target=` | One or many official parent results |
| `GET /flows/jobs/:id/:operation?queueName=&target=` | State predicates, `toJSON`, `asJSON`, dependency/failure reads |
| `GET /flows/jobs/:id/waitUntilFinished?queueName=&target=&ttl=` | Bounded 1–60,000 ms completion wait; dedicated TCP and browser deadlines use `ttl + 5,000 ms` |
| `POST /flows/jobs/:id/:operation?queueName=&target=` | Progress/log/delay/priority/log retention/deduplication, dependency release and promote; payload replacement, retry and removal are rejected |

Every operation first resolves the ID and queue through the official flow
reader, so a caller cannot retarget a job by changing only the displayed queue.
Bodies are size/type bounded and unknown options fail before a TCP connection is
opened. Worker-lease transitions and process-local `discard()` remain inside the
real Worker process.

For `updateProgress`, numeric values preserve the optional message. Object
values follow the v2.9.3 Flow Job contract (`progress: 0` plus the serialized
object as the message) after strict JSON, prototype, depth, value-count, and
65,536-byte validation.

## Queue SDK operations

The Bunqueue HTTP server can write rate and concurrency policies but does not
expose the matching read contracts. Queue Control therefore uses a pinned local
agent bridge over the pinned official Bunqueue 2.9.23 `Queue` client:

| Agent endpoint | Official Queue contracts |
| --- | --- |
| `GET /queue-operations/:queue/limits?target=&maxJobs=` | `getGlobalRateLimit`, `getGlobalConcurrency`, `getRateLimitTtl`, `isMaxed` |
| `GET /queue-operations/:queue/groups?target=&groupId=&maxJobs=&maxCount=&start=&end=` | `getGroupJobsCount`, `getGroupsJobsCount`, `getGroupActiveCount`, `getGroupRateLimit`, `getGroupRateLimitTtl`, `getGroupConcurrency`, `isGroupPaused`, `getGroupJobs`, `getCountsPerPriorityForGroup` |
| `POST /queue-operations/:queue/groups/pause?target=` | `pauseGroup` |
| `POST /queue-operations/:queue/groups/resume?target=` | `resumeGroup` |
| `POST /queue-operations/:queue/groups/rate-limit?target=` | `setGroupRateLimit` |
| `POST /queue-operations/:queue/groups/rate-limit/remove?target=` | `removeGroupRateLimit` |
| `POST /queue-operations/:queue/groups/concurrency?target=` | `setGroupConcurrency` |
| `POST /queue-operations/:queue/groups/concurrency/remove?target=` | `removeGroupConcurrency` |
| `GET /queue-operations/:queue/deduplication?target=&deduplicationId=` | `getDeduplicationJobId` |
| `POST /queue-operations/:queue/deduplication/remove?target=` | `removeDeduplicationKey` |
| `GET /queue-operations/:queue/metrics?target=&type=&start=&end=` | Paged `getMetrics` for completed or failed buckets |
| `POST /queue-operations/:queue/events/trim?target=` | Bounded `trimEvents` retention mutation |

The agent accepts only the managed server target, exact query/body fields,
validated queue/group names, positive safe-integer group policies, inclusive
group-job pages of at most 100 entries, and bounded pagination/retention values.
Operations are serialized. Deduplication-key removal and journal trimming
require explicit UI confirmation; trimming lifecycle events does not remove
metric buckets.

The `/metrics/history` page requests completed and terminal-failed metrics
separately with explicit inclusive ranges: `0..59`, `0..1439` or `0..10079`.
Metric indices are bounded to 100,000 and explicit spans to 10,080 buckets;
legacy `end=-1` remains accepted. These metric-only limits do not change group
pagination. Native buckets are newest-first and anchored independently at
`floor(meta.prevTS / 60000) * 60000`. Window totals sum returned buckets, while
`meta.count` is lifetime terminal activity. No historical percentiles are inferred.

The remaining client methods are deliberately not operator commands:
`removeDlqJob` is E2E-validated but deliberately not exposed: its queue + job ID
input is not an atomic generation precondition when custom IDs can be reused.
Worker-lease transitions (`extendJobLock`, `moveJobTo*`) require the owning
worker token; `waitUntilReady`, `disconnect`, and `close` are adapter lifecycle;
`discard` is process-local; and `forward` owns a long-lived arbitrary-destination
runtime. Generic Drain/Clean/Obliterate and non-atomic retry paths remain
flow-destructive and fail closed as documented below. Compatibility aliases are
covered through their acknowledged remote counterparts rather than duplicated
as fire-and-forget controls.

## Native discovery and monitoring

`/search` and `/failures` use immutable captured profile targets through the
validated `bq` client. They do not switch the active profile while scanning.

| Public HTTP read | Purpose |
| --- | --- |
| `GET /dashboard/queues?limit=&offset=` | Queue names with native pagination metadata |
| `GET /queues/:queue/jobs/list?states=&limit=&offset=` | Read job pages without claiming them |
| `GET /queues/:queue/dlq?limit=&offset=` | Nested failed-job evidence and attempts |
| `GET /jobs/:id` | Existing inspector, after validating and activating the original source profile |
| `GET /prometheus` | Native Prometheus exposition, configured by `/monitoring` exports |

The similarly named `GET /queues/:queue/jobs` claims work and is never used by
discovery. Scan budgets and source failures are visible; offset pages can move
during processing. See [native operations](guide/native-operations.md) for limits,
saved-view storage and monitoring execution scopes. Exported metric alert rules
are evaluated externally by Prometheus/Alertmanager; native job event delivery
uses the existing server Webhooks API. No new dashboard notification service,
identity provider, roles or audit API is introduced.


## S3 backup agent

| Agent endpoint | Contract |
| --- | --- |
| `GET /backup/status?target=` | Official Bunqueue 2.9.3 CLI JSON status |
| `GET /backup/list?target=` | Remote object list |
| `POST /backup/configure?target=` | Atomically replace only whitelisted `S3_*` config keys |
| `POST /backup/now?target=` | Create a consistent backup |
| `POST /backup/restore?target=` | Restore only while stopped and only when the confirmed database snapshot is unchanged |

Commands are serialized, time/output bounded, spawned without a shell, and run
with the managed database path. The restore body includes the chosen object key
plus path/existence/size/WAL/SHM/mtime evidence from `/control/status`.

## Response-shape gotchas (important)

| Endpoint | Envelope | Notes |
| --- | --- | --- |
| `GET /storage` | `{ ok, data: { diskFull, error, since } }` | **wrapped in `data`**; no `path` field |
| `GET /webhooks` | `{ ok, data: { webhooks[], stats } }` | **wrapped in `data`** |
| `GET /workers` | `{ ok, data: { workers[], stats } }` | **wrapped in `data`** |
| `GET /ping` | `{ ok, data: { pong, time } }` | **wrapped in `data`** |
| `GET /health` | `{ ok, status, version, uptime, queues, connections, memory, storage? }` | flat; `ok` is a **health flag**. Disk-full returns the structured degraded body with **HTTP 503**, which both clients deliberately accept as diagnostic data |
| `GET /queues/:q/dlq` | `{ ok, entries[], total }` | flat (no `data`) |
| `GET /queues/:q/dlq/stats` | `{ ok, stats }` | flat |
| `GET /crons` | `{ ok, crons[] }` | flat |
| `GET /queues/:q/counts` | `{ ok, counts }` | flat |
| `GET /queues/summary` | `[{ name, paused, counts:{waiting,active,completed,failed,delayed} }]` | **bare array**, no `{ ok }` envelope at all; one round-trip for every queue's full counts (see [pages.md](pages.md) / A5 in the project changelog) |

- **DLQ entry** = `{ job, enteredAt, reason, error, attempts[] }`. The job is
  **nested**; there is no top-level `id`/`name`. Both clients use
  `entry.job.id` and model the attempt history as an array.
- **Jobs have a first-class `name`**, separate from arbitrary user `data`, and
  expose **`startedAt` / `completedAt`** (not `processedOn` / `finishedOn`).
  Duration = `completedAt − startedAt`. Direct and list reads embed terminal
  `returnvalue` and `failedReason`; the dedicated `GET /jobs/:id/result` route
  remains available for older compatible servers.
- **Job `timeline`** (`Array<{state,timestamp,worker?,error?,attempt?}>`) is
  pushed on every state transition (enqueue, start, complete/fail, requeue)
  and, despite an in-source comment suggesting otherwise, **is persisted**
  to SQLite as a packed blob and restored on read, capped at 20 entries
  (`MAX_TIMELINE_ENTRIES`). It's present for completed and DLQ'd jobs too, not
  just in-memory ones.
- **`backoffConfig`** is `{ type: 'fixed'|'exponential', delay, maxDelay? } |
  null`. `null` doesn't mean "no backoff", it means the job used the plain
  numeric `backoff` field with the server's default strategy (exponential,
  `job.backoff * 2^attemptsMade`, ±50% jitter, capped at 1h). Bunqueue 2.9.23
  accepts numeric and structured `{ type, delay, maxDelay? }` backoff inputs
  (including in Cron `jobOptions.backoff`), and SQLite's list-row serializer
  decodes `extended_options` so `/jobs/list` restores `backoffConfig`, `repeat`,
  `stallTimeout`, `stackTraceLimit`, and deduplication fields alongside
  `GET /jobs/:id`.
- Job `delay` is **milliseconds, relative**; timestamps are ms.

## Strict mode: `{ ok: false }` on HTTP 200

Several mutating endpoints return **HTTP 200 even on logical failure**, with
`{ ok: false, error }` in the body, cancelling a job that's already
finished, purging an empty DLQ, rate-limiting an unknown queue, etc. `bq.ts`'s
`call()` parses every response and throws a `BqError` when it sees
`ok === false`, so these now surface as errors at the call site instead of
silently resolving as success. **One deliberate exception:** `bq.health()`
passes `strict:false`, because `/health`'s `ok` field means "is the server
healthy" (legitimately `false` in the informative HTTP 503 disk-full response),
treating that as a thrown error would break any page rendering a
"degraded" state. If you add a new endpoint whose `ok` means something other
than request-success, follow that pattern (`srv(path, init, false)`) rather
than special-casing it in a page.

`lib/api.ts` (the classic client) implements the same logical-failure check,
with `strict:false` for health/storage responses whose `ok` field represents
health rather than request success.

## Job action gating

The upstream endpoints below still exist, but endpoint availability is not the
same as dashboard authorization. `lib/jobActions.ts::actionGates(state)` is the
single client-side model used by `JobInspector` and `JobsPro`; it additionally
fails closed where v2.9.3 cannot prove worker or reverse-flow safety:

| Action | Endpoint | Upstream scope | Dashboard exposure |
| --- | --- | --- | --- |
| Cancel | `DELETE /jobs/:id` | Queue-resident jobs | **Never.** Hidden reverse dependencies can be stranded. |
| Discard (→ DLQ) | `POST /jobs/:id/discard` | Queue or processing location, without an expected-state precondition or terminal flow-failure resolution | **Never.** A stale runnable snapshot can become active, and a flow child can strand its parent. |
| Edit data | `PUT /jobs/:id/data` | Replaces the complete payload | Waiting/delayed/prioritized non-Flow jobs only. Flow jobs are read-only because replacement would erase reserved parent/children metadata. |
| Set priority / delay | `PUT /jobs/:id/priority` · `PUT /jobs/:id/delay` | Queue location (and active for some delay paths) | Waiting/delayed/prioritized only. |
| Promote | `POST /jobs/:id/promote` | Delayed only | Delayed only. |
| Retry active | `POST /jobs/:id/move-to-wait` | Active only | **Never.** It can duplicate side effects from the still-running worker. |
| Retry from DLQ | `POST /queues/:q/dlq/retry { jobId }` | Failed/DLQ | **Never.** The separate GET + POST has no atomic job-generation, state or topology precondition; the POST can hit a different job recreated under the same ID. |
| Requeue | `POST /queues/:q/retry-completed { id }` | Completed only | **Never.** Upstream `retryCompleted` does not reconstruct dependency registration or original flow order. |

A logical `{ok:false}` always throws. The dashboard also refuses unsafe actions
before transport, even where the upstream handler would accept them. A pinned
target, exact ID and fresh empty-topology snapshot cannot authorize DLQ retry:
none of those observations is an atomic condition on the later POST.

The dashboard Copilot uses the same fail-closed policy. Its only mutating tools
are Promote, Pause and Resume; DLQ retry and completed-job requeue are absent.

## Request bodies

| Action | Method · Path | Body |
| --- | --- | --- |
| Add job | `POST /queues/:q/jobs` | `{ name?, data, priority?, delay?, maxAttempts?, backoff?, timeout?, jobId?, removeOnComplete?, removeOnFail?, durable?, ttl?, uniqueKey?, lifo?, tags?, groupId?, dependsOn?, repeat? }` → `{ ok, id }`. `name` defaults to `default` and is separate from user `data`. The upstream single route does not forward `groupMaxSize`, `stallTimeout`, `dedup`, or `stackTraceLimit`; when any of those fields is set the Dashboard deliberately uses the bulk route even for one job, preventing silent option drops. Bunqueue 2.9.23 supports both interval (`every`) and cron (`pattern`) repeats plus `limit`, `tz`, `startDate`, `endDate`, `immediately`, `offset`, and `jobId` (while rejecting `jobId`/`customId` or `dependsOn` combined with `repeat`). The client validates and sends one captured JSON representation, preventing mutable getters or root `toJSON()` from changing repeat, backoff, IDs, dependencies or topology after preflight |
| Add bulk | `POST /queues/:q/jobs/bulk` | `{ jobs: JobInput[] }` → `{ ok, ids }`; the domain shape calls a custom id `customId`, so the client translates dashboard `jobId` before sending. Bulk spec mode preserves all single-add fields plus 2.9.3 `groupMaxSize`, grouped priority (`0..2097151`), `stallTimeout`, `dedup`, `stackTraceLimit` and `timestamp`. It rejects `parentId`, `childrenIds` and the four dependency-failure flags, which require atomic Flow creation, as well as the persisted compatibility fields `keepLogs`, `sizeLimit`, `debounceId` and `debounceTtl`, which v2.9.3 does not enforce as enqueue controls. The dashboard incrementally serializes at most 10,000 jobs, caps the exact translated JSON envelope at 64 MiB, validates repeat/ID/dependency/topology safety from those captured fragments, and sends the same string so getters or `toJSON()` cannot create a second-pass bypass |
| Update data | `PUT /jobs/:id/data` | `{ data }` |
| Change priority | `PUT /jobs/:id/priority` | `{ priority, lifo? }` |
| Change/move delay | `PUT /jobs/:id/delay` · `POST /jobs/:id/move-to-delayed` | `{ delay }` (ms) |
| Fail | `POST /jobs/:id/fail` | `{ error?, unrecoverable?, stack? }` |
| Clean | `POST /queues/:q/clean` | `{ grace?, state?, limit? }` → `{ ok, count }`; upstream route documented, intentionally not exposed outside session-owned Benchmark cleanup |
| Promote delayed | `POST /queues/:q/promote-jobs` | `{ count? }` → `{ ok, count }` |
| Retry completed | `POST /queues/:q/retry-completed` | Upstream accepts `{ id? }` → `{ ok, count }` (omitting `id` targets every completed job), but the dashboard never calls it because `retryCompleted` does not rebuild dependency registration/flow order |
| Rate limit | `PUT /queues/:q/rate-limit` | `{ limit, duration?, ttl? }` |
| Concurrency | `PUT /queues/:q/concurrency` | `{ concurrency }` (or `{ limit }`) |
| Stall config | `PUT /queues/:q/stall-config` | `{ config: { enabled, stallInterval, maxStalls, gracePeriod } }` |
| DLQ policy | `PUT /queues/:q/dlq-config` | Upstream accepts `{ config: { autoRetry, autoRetryInterval, maxAutoRetries, maxAge, maxEntries } }`. Dashboard saves omit `maxAge` and `maxEntries` because they drive destructive expiry/evacuation without an atomic target check; those fields are read-only. It may send `autoRetry:false` but rejects enabling it. |
| Retry DLQ | `POST /queues/:q/dlq/retry` | Upstream accepts `{ jobId? }`; the dashboard never calls either the exact-ID or retry-all form because the mutation has no atomic generation/state/topology precondition |
| Create/upsert cron | `POST /crons` | Last-writer-wins upsert `{ name, jobName?, queue, data?, schedule? \| repeatEvery?, priority?, timezone?, dedup?, jobOptions? }`; `jobName` is assigned to every spawned job and defaults to `default`; there is no atomic create-only precondition |
| Add webhook | `POST /webhooks` | `{ url, events[], queue?, secret? }` (events ∈ `job.pushed/started/completed/failed/progress`) |

Benchmark workers call `pull-batch` with an explicit per-run owner and require
one non-empty lease token per returned job. The same tokens are forwarded to
heartbeat, batch acknowledgement, and pre-ACK move-to-wait compensation. This
is required by Bunqueue 2.9.3's PostgreSQL lease contract and keeps benchmark
completion portable across brokers instead of relying on process-local lock
ownership.

## Live stream

`GET /events` (or `/events/queues/:q`), SSE. The **first frame is a
handshake**, `retry: 3000` followed by `data: {"connected":true,"clientId":…}`
with **no `event:` line**, so it parses with the SSE-spec default event name
`"message"`, not a literal `"connected"` event (see
[known-issues.md](known-issues.md) for the dashboard-side consequence). After
that: `job:pushed`, `job:active`, `job:completed`, `job:failed`, `job:progress`, … plus `queue:counts` and periodic `stats:snapshot` /
`health:status` system frames. Job-event payloads carry `queue`/`jobId`/
`timestamp` plus optional `error`/`progress`/`prev`/`delay`; lifecycle SSE
payloads still do not include the first-class job name. `useActivityStream` maps event
suffix → status and keeps a bounded buffer + counters + rolling throughput.
The fetch client requires `Content-Type: text/event-stream`; a proxy fallback
returning HTML/JSON with HTTP 200 is rejected instead of entering a silent
reconnect loop.

## Auth

If the server sets `AUTH_TOKENS`, enter a token in Settings for the current
browser session; `bq`/`api` send `Authorization: Bearer <token>`, and the SSE
reader (fetch-based, not `EventSource`) sends it too. `EventSource` can't carry
custom headers, which is exactly why `lib/sse.ts` exists instead of the native
API. Never put the token in a `VITE_*` value: it would be plaintext in the
public bundle.

A remote/proxied all-in-one dashboard also requires its server-side
`BUNQUEUE_TOKEN` on every `/api/*` request. Enter the same value in Settings;
the proxy validates it and forwards the Authorization header unchanged. If the
upstream enables `AUTH_TOKENS`, it must accept that value too.
