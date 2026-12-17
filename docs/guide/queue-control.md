---
title: Queue Control
description: Operate one queue from a single console to pause it, promote delayed jobs, set rate and concurrency limits, and edit stall or DLQ policy.
---

# Queue Control

Operate one queue from a single console. Open it to pause or resume a queue, promote delayed jobs, replace its limits, or edit its stall and DLQ policy.

**Route:** `/queue-control` · **Needs:** Bunqueue HTTP API, plus the Control agent for **Queue SDK operations**

![Queue Control screen with pause, limits, and policy cards](../screenshots/queue-control.png)

## What you can do

| Task | How |
| --- | --- |
| Pick a queue | Choose it in the selector at the top. The first discovered queue loads by default. |
| Pause or resume | Click **Pause** or **Resume** in the **Lifecycle** card. It runs at once, with no confirmation. |
| Promote delayed jobs | Leave **Promote N** blank for all, or enter a count. Click **Promote delayed** and confirm. |
| Set a rate limit | Enter a positive **Limit** and **Window (ms)** (`duration`), and pick **Permanent** or **Expires after** with a **TTL (ms)**. Click **Replace policy** and confirm. |
| Set a concurrency limit | Enter **Concurrency**, the maximum in-flight count, and pick **Permanent** or **Expires after** with a **TTL (s)**. Click **Replace policy** and confirm. An expiring override reverts on its own when the TTL elapses. |
| Clear a limit | Type the exact queue name. Click **Ensure no rate limit** or **Ensure no concurrency limit** and confirm. |
| Edit stall detection | Toggle **enabled** and set **Stall interval (ms)**, **Max stalls**, and **Grace period (ms)**. Click **Save**. |
| Edit DLQ policy | Turn off **auto-retry** if it is on, and set **Retry interval (ms)** and **Max auto-retries**. Click **Save**. |

Each lifecycle or limit write first checks that the queue still exists. A status line beside the selector reports the result.

### Queue SDK operations

| Section | What it does |
| --- | --- |
| Limits readback | Shows the live **Global rate limit**, **Rate-limit TTL**, **Global concurrency**, and **Capacity** (saturation). **Refresh limits** reloads it. |
| **Groups** | **List groups** shows every group with pending jobs and its status (`waiting`, `limited`, `maxed`, `paused`), with a count per status. Click a status to filter, and **Inspect** to load that group. **Read group** shows status, counts, pause state, stored limits (**Stored meta**), a page of pending jobs, and per-priority counts. Buttons pause or resume the group and set or clear its limits. A blank **Concurrency TTL (s)** sets a permanent group concurrency; a value makes it expire. |
| **Deduplication registry** | **Find owner** resolves a deduplication ID to its current job. **Remove key** releases the key after confirmation. |
| **Durable queue telemetry** | **Read metrics** reads paged 1-minute `completed` or `failed` buckets. **Trim journal** bounds the lifecycle event journal after confirmation. |

## What you see

A status dot beside the selector marks the queue **Active** (green) or **Paused** (amber). Eight live counters follow:

| Counter | Meaning |
| --- | --- |
| `waiting` | Jobs ready to run now |
| `prioritized` | Ready jobs held in priority order |
| `active` | Jobs locked by running workers |
| `completed` | Retained completed jobs |
| `failed` | Jobs dead-lettered after exhausting retries |
| `delayed` | Jobs scheduled for a future time |
| `waiting-children` | Flow parents waiting on child jobs or dependencies |
| `paused` | Jobs held while the queue is paused |

Below the counters sit the **Lifecycle** card, the **Rate-limit policy** and **Concurrency policy** cards, the **Queue SDK operations** console, and the **Stall detection** and **DLQ policy** forms.

## API calls

| Action | Request |
| --- | --- |
| Discover queues | `GET /dashboard/queues`, every 30 s |
| Counts and paused state | `GET /dashboard/queues/:q?includeJobs=false`, on the global refresh interval (`3000 ms` by default, floor `500 ms`) |
| Stall and DLQ config | `GET /queues/:q/stall-config`, `GET /queues/:q/dlq-config`, every 30 s |
| Check before a write | `GET /queues/summary` |
| Pause, resume, promote | `POST /queues/:q/pause`, `POST /queues/:q/resume`, `POST /queues/:q/promote-jobs` |
| Rate limit | `PUT /queues/:q/rate-limit` with `{ limit, duration, ttl? }`, or `DELETE /queues/:q/rate-limit` |
| Concurrency | `PUT /queues/:q/concurrency` with `{ concurrency, ttlSeconds? }`, or `DELETE /queues/:q/concurrency` |
| Save policy | `PUT /queues/:q/stall-config`, `PUT /queues/:q/dlq-config` |
| Queue SDK operations | Control agent `/queue-operations/:queue/*`, reached as `/agent/queue-operations/:queue/*` through the all-in-one server |

## Limits

::: warning Pause and resume act immediately
**Pause** and **Resume** run without a confirmation prompt. Check the status dot afterward.
:::

- **Destructive actions are disabled.** **Requeue completed**, **Drain**, and **Clean** stay disabled, and Obliterate and DLQ retry or purge are not offered. Bunqueue has no atomic reverse-dependency lookup, generation-checked DLQ retry, or flow-order-preserving `retryCompleted`, so they could strand flow parents in other queues.
- **Auto-retry is disable-only.** You can save `autoRetry: false` but not turn it on, because Bunqueue cannot prove that a DLQ entry has no hidden flow dependents before a background retry.
- **DLQ retention is read-only.** **Max age (ms)** and **Max entries** are shown and left out of saves, so lowering retention cannot evict entries without a topology check. A save sends only `autoRetry`, `autoRetryInterval`, and `maxAutoRetries`.
- **Whole numbers only.** Rate limit and concurrency take safe positive integers. Stall and DLQ fields take safe integers of `0` or more. A concurrency TTL takes positive seconds, decimals allowed, up to one year.
- **Group status needs pending jobs.** Bunqueue reports a status only for groups with pending jobs, so an idle group is absent from **List groups** and shows **No pending jobs** in **Read group**.
- **Group deletion and repair are not offered.** `deleteGroup`, `deleteGroups`, `removeOrphanedJobs`, `repairMaxedGroup`, and `repairStalledKey` remove or rewrite jobs without a flow dependency check.
- **HTTP writes replace the policy.** Rate limit and concurrency cannot be read back over HTTP. **Queue SDK operations** shows the authoritative state and refreshes after each change.
- **Queue SDK operations are pinned.** Calls go to the running port of the Bunqueue server that the control agent manages. Access is serialized, and each call uses a dedicated `Queue` connection that closes afterward.
- **Switching discards work.** Changing queue drops unsaved edits, snapshots, and receipts. Changing connection profile cancels in-flight reads and refreshes, so results never cross brokers.
- **Config forms follow the server.** If the stall or DLQ config fails to load, its panel shows an error card with **Retry** instead of empty inputs. A config change made elsewhere on the same queue can overwrite unsaved edits.
- **No per-queue URL.** For a bookmarkable URL with per-queue workers, priority buckets, and a backlog sparkline, open `/queues/:name` from [Queues](/guide/queues).

## Related

- [Queues](/guide/queues): the queue list and the `/queues/:name` detail view.
- [DLQ Control](/guide/dlq-control): triage one queue's dead-lettered jobs and export them as CSV.
- [Job Flows](/guide/flows): the parent and child trees that the disabled actions protect.
- [Search, Failures & History](/guide/native-operations): retained 1 h, 24 h, and 7 d queue metric history.
