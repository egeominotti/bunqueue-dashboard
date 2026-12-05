---
title: Job Inspector
description: Look up any job by ID or custom ID, inspect full Bunqueue metadata, wait for completion, clone jobs, and run state-gated actions.
---

# Job Inspector

Look up any single job to inspect its metadata, payload, return value, errors, logs, children, timeline, and retry schedule, and run only the actions allowed for its current state.

**Route:** `/job` (supports `?id=<jobId>` and `?custom=<customId>`)

![Job Inspector](../screenshots/job-inspector.png)

## What you see

A lookup bar at the top switches between **By job ID** and **By custom ID** and updates the URL for bookmarking. Once a job loads, header actions provide **View flow** (when the job has a parent or children), **Clone** (pre-fills [Add Job](/guide/add-job)), and **Download JSON**.

### Detail cards (left column)

| Card | Content |
| --- | --- |
| **Summary** | Copyable job ID, clickable queue link (`/queues/:name`), status badge, `name`, priority, attempts, progress (with optional `progressMessage`), timestamps, duration, copyable `customId` and `uniqueKey`, clickable `parentId`, `groupId`, `cronName`, `timeout`, `ttl`, `stallTimeout`, `repeat`, `dedup`, flags (`LIFO`, `Durable`, `Manually parked`), and `tags`. |
| **Data** | Formatted JSON payload. Editable only while a non-Flow job is in `waiting`, `prioritized`, or `delayed`. |
| **Result** | Return value for `completed` jobs, with copy and JSON download buttons. |
| **Error** | Last failure message, attempt number, timestamp, and copyable stack trace (shown above Data for `failed` jobs; preview truncates at 262,144 characters, while **Download JSON** exports the full stack). |
| **Logs** | Structured entries shown as time, colored level, and message (other shapes fall back to JSON), with **Refresh**, append (`info`, `warn`, `error`), and confirmed **Clear logs**. |
| **Child values** | Lazy-loaded resolved return values for flow parents. |
| **Timeline & Backoff** | State transition history (up to the 20 latest entries) and projected retry intervals. |

## What you can do

- Open `⌘K` / `Ctrl+K`, type any ID, and select **Inspect job** or **Inspect custom ID** to jump directly to `/job?id=...` or `/job?custom=...`.
- Click **Clone** to open [Add Job](/guide/add-job) pre-filled with the job's queue, name, payload, priority, attempts, structured backoff (`maxDelay`), timeout, TTL, stall timeout, stack trace limit, tags, group ID, and dedup options.
- Edit JSON in the **Data** card and click **Save data** when permitted; invalid JSON is rejected locally.
- On any non-terminal job (`waiting`, `prioritized`, `active`, `delayed`, `waiting-children`, `paused`), click **Wait for completion (15s)** to run a bounded wait via `POST /jobs/:id/wait`. Click **Cancel wait (15s)** to abort early; the job reloads automatically when the wait ends.

### State-gated actions (right rail)

| Action | Allowed states | Behavior |
| --- | --- | --- |
| **Promote (run now)** | `delayed` | Moves the job to waiting immediately (`POST /jobs/:id/promote`). |
| **Set priority (+ LIFO)** | Runnable queued states | Updates priority (`0` to `2,097,151` when grouped) with an optional LIFO toggle (`PUT /jobs/:id/priority`). |
| **Set delay (ms)** | Runnable queued states | Reschedules delay in milliseconds (`PUT /jobs/:id/delay`). |
| **Set progress (+ message)** | `active` only | Updates `0` to `100` progress and optional `progressMessage` (max 512 characters) via `POST /jobs/:id/progress`. |
| **Wait for completion (15s)** | Non-terminal states | Bounded long-poll via `POST /jobs/:id/wait` with abort support. |

::: warning Unsafe mutations fail closed
- Active jobs expose progress updates only. Bunqueue cannot stop worker code already executing a job, so failing, moving, or discarding it could run side effects twice.
- Cancel, Delete, and Discard are disabled in every state because Bunqueue has no atomic reverse-dependency check or expected-state Discard precondition.
- DLQ retry (`failed`) and completed requeue (`completed` / `retryCompleted`) are disabled because neither guarantees atomic generation/topology safety or restores flow dependency order.
:::

## Controls, options & behavior

::: details Endpoints and fetch model
- No polling and no SSE. The inspector fetches once per lookup, then reloads only after an action, a Logs refresh, expanding child values, or finishing a wait.
- Endpoints: `GET /jobs/:id`, `GET /jobs/custom/:customId`, `GET /jobs/:id/result`, `GET`/`POST`/`DELETE /jobs/:id/logs`, `GET /jobs/:id/children`, `POST /jobs/:id/wait`, `POST /jobs/:id/promote`, `PUT /jobs/:id/data|priority|delay`, and `POST /jobs/:id/progress`.
- Rapid lookups are sequence-guarded so an earlier slow response never overwrites a newer one.
:::

## Safety & limits

- **Flow payload lock:** jobs with `parentId`, `childrenIds`, or reserved FlowProducer payload keys keep the Data editor read-only so full-payload writes cannot break flow topology.
- **Backoff approximation:** projected retry times omit server-side jitter (up to +/-50% for exponential backoff and +/-20% for fixed backoff).
- **Timeline cap:** keeps only the 20 most recent transitions; older retries drop off.
- **Log deletion confirmation:** **Clear logs** confirms before calling `DELETE /jobs/:id/logs`.

## Related pages

- [Add Job](/guide/add-job): destination for **Clone** pre-fill
- [Jobs Explorer](/guide/jobs): browse and filter jobs by queue and state
- [Job Flows](/guide/flows): inspect parent-child dependency trees
- [DLQ Control](/guide/dlq-control): single-queue dead-letter triage
