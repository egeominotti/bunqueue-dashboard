---
title: Queue Control
description: Pause or resume a queue, promote delayed jobs, set explicit rate-limit and concurrency policies, inspect live Queue SDK state, and edit stall or DLQ configs.
---

# Queue Control

Operate a single queue from one console: toggle pause state, promote delayed jobs, apply rate-limit and concurrency policies, run live Queue SDK operations, and edit stall or DLQ configuration.

**Route:** `/queue-control` (for a bookmarkable per-queue URL with active per-queue workers, priority buckets, and a backlog sparkline, open `/queues/:name` from [Queues](/guide/queues))

![Queue Control](../screenshots/queue-control.png)

## What you see

Select a queue at the top (the first discovered queue loads by default). A status dot marks **Active** (green) or **Paused** (amber) beside the latest action message.

### Eight live state counters

| State | Meaning |
| --- | --- |
| **Waiting** | Jobs ready to run immediately. |
| **Prioritized** | Ready jobs held in priority order. |
| **Active** | Jobs currently locked by running workers. |
| **Completed** | Retained completed jobs. |
| **Failed** | Jobs dead-lettered after exhausting retries. |
| **Delayed** | Jobs scheduled for a future time. |
| **Waiting-children** | Flow parents waiting on child jobs or dependencies. |
| **Paused** | Jobs held while the queue is paused. |

Below the counts sit the **Lifecycle** card, **Rate-limit** and **Concurrency** desired-state cards, the **Queue SDK operations** console, and the **Stall detection** and **DLQ policy** forms.

## What you can do

- **Pause / Resume:** toggle queue processing with one button; re-checks queue existence before writing.
- **Promote delayed:** move every delayed job, or only the first *N*, to waiting right away.
- **Set or clear Rate Limit:** replace the policy with an explicit positive `limit`, mandatory positive **Window (ms)** (`duration`), and either a permanent policy or an expiring **TTL**. Clearing (**Ensure no rate limit**) requires typing the exact queue name.
- **Set or clear Concurrency:** replace the maximum in-flight count (`{ concurrency }`), or clear it after typing the exact queue name.
- **Run Queue SDK operations:** inspect authoritative global rate-limit, concurrency, remaining TTL, and saturation contracts; read per-group counts, pause state, pending-job pages, and per-priority counts; pause/resume a group or set/clear its limits; resolve or release a deduplication key; read paged 1-minute completed/failed metric buckets; and trim the bounded lifecycle event journal after confirmation.
- **Edit Stall detection:** toggle enabled and enter safe integers for **Stall interval (ms)**, **Max stalls**, and **Grace period (ms)**, then click **Save**.
- **Edit DLQ policy:** turn off `autoRetry` if enabled upstream and update **Retry interval** and **Max auto-retries**, then click **Save**.

## Controls, options & behavior

| Panel | Rules |
| --- | --- |
| **Rate limit & Concurrency** | Safe positive integers only. HTTP writes replace the policy directly; the SDK console below reads back the authoritative state and refreshes after mutations. |
| **DLQ policy** | `autoRetry` is disable-only (`autoRetry: false`). **Max age** and **Max entries** stay read-only and are omitted from save payloads so lowering retention cannot evict entries without topology checks. |
| **Queue and profile switching** | Switching queues discards unsaved edits, snapshots, and receipts immediately. Switching connection profiles cancels in-flight reads and post-mutation refreshes so results never cross brokers. |

::: details Endpoints and Queue SDK bridge
- Queue discovery polls `GET /dashboard/queues` every 30 s. Selected queue counts and paused state poll `GET /dashboard/queues/:q?includeJobs=false` on the global cadence (default 3 s, floor 500 ms); stall and DLQ configs poll every 30 s (`GET /queues/:q/stall-config`, `.../dlq-config`).
- Enabled HTTP mutations: `POST .../pause`, `.../resume`, `.../promote-jobs`; `PUT`/`DELETE .../rate-limit` (`{ limit, duration, ttl? }`) and `.../concurrency` (`{ concurrency }`); `PUT .../stall-config` and `.../dlq-config` (sends only `autoRetry`, `autoRetryInterval`, and `maxAutoRetries`).
- **Queue SDK operations** call `/agent/queue-operations/:queue/*`, pinned to the managed server's running port, with serialized access and a dedicated `Queue` connection closed after each call.
:::

## Safety & limits

::: warning Flow-destructive operations fail closed
**Drain**, **Clean**, **Obliterate**, **Requeue completed**, and **DLQ retry / purge** stay disabled. Bunqueue lacks an atomic reverse-dependency lookup, generation-checked DLQ retry, and flow-order-preserving `retryCompleted`, so queue-wide deletion or requeue could strand cross-queue flow parents.
:::

- **Config load errors:** if either stall or DLQ config fails to load, the panel displays an error card with **Retry** instead of empty inputs.
- **External config edits:** a background change made elsewhere on the same queue may overwrite unsaved form edits.

## Related pages

- [Queues](/guide/queues): queue overview and `/queues/:name` (`QueueDetailPro`) drill-in
- [DLQ Control](/guide/dlq-control): single-queue dead-letter triage and CSV export
- [Job Flows](/guide/flows): parent-child trees protected by the fail-closed policy
- [Search, Failures & History](/guide/native-operations): retained 1 h, 24 h, and 7 d queue metric history
