---
title: Job Inspector
description: Look up one job by ID or custom ID, read its payload, result, errors and logs, and run the actions its state allows.
---

# Job Inspector

Look up one job to read its metadata, payload, live output stream, result, errors, logs, children, and retry schedule. The screen offers only the actions that are safe in the job's current state.

**Route:** `/job` (accepts `?id=<jobId>` or `?custom=<customId>`) · **Needs:** Bunqueue HTTP API

![Job Inspector screen with one job, its data, and its actions](../screenshots/job-inspector.png)

## What you can do

| Task | How |
| --- | --- |
| Look up a job | Choose **By job ID** or **By custom ID**, enter the value, and click **Look up**. |
| Jump from any screen | Press `⌘K` or `Ctrl+K`, type an ID, and pick **Inspect job "..."** or **Inspect custom ID "..."**. |
| See the job's flow | Click **View flow** to open `/flows?root=<id>`. It shows only when the job has a parent or children. |
| Clone the job | Click **Clone** to open [Add Job](/guide/add-job) with this job's settings filled in. |
| Export the job | Click **Download JSON**. |
| Edit the payload | Edit the **Data** card and click **Save data**. Invalid JSON is rejected locally. |
| Manage logs | In **Logs**, click **Refresh**, append an `info`, `warn`, or `error` entry, or click **Clear logs** and confirm. |
| Wait for the result | Click **Wait for completion (15s)**, or **Cancel wait (15s)** to stop early. The job reloads when the wait ends. |

Every lookup updates the URL, so you can bookmark it. A custom ID lookup resolves to the canonical `?id=` URL.

**Clone** copies the queue, name, payload (without flow metadata keys), priority, weight, attempts, structured backoff with `maxDelay` and `jitter`, timeout, TTL, stall timeout, stack trace limit, tags, group ID, dedup options (including `keepLastIfActive`), and structured `removeOnComplete` and `removeOnFail` retention.

### State-gated actions

The **Actions** rail enables each control only in the states listed.

| Action | Allowed states | Request and range |
| --- | --- | --- |
| **Promote (run now)** | `delayed` | `POST /jobs/:id/promote`. Moves the job to waiting at once. |
| **Set priority**, with a **LIFO** toggle | `waiting`, `delayed`, `prioritized` | `PUT /jobs/:id/priority`. `-1,000,000` to `1,000,000`, or `0` to `2,097,151` for a grouped job. |
| **Set delay (ms)** | `waiting`, `delayed`, `prioritized` | `PUT /jobs/:id/delay`. From 0 to 365 days, in milliseconds. |
| **Set progress**, with a message | `active` | `POST /jobs/:id/progress`. Progress `0` to `100`, message up to 512 characters. |
| **Wait for completion (15s)** | `waiting`, `prioritized`, `active`, `delayed`, `waiting-children`, `paused` | `POST /jobs/:id/wait`. A bounded wait that you can abort. |

## What you see

| Card | Content |
| --- | --- |
| **Summary** | Job ID, queue link (`/queues/:name`), status badge, `name`, **Processed by** (`processedBy`), priority, **Weight**, attempts, **Attempts started** (broker claims, `attemptsStarted`), progress with optional `progressMessage`, timestamps, and duration. Also `customId`, `uniqueKey`, `parentId`, `groupId`, `cronName`, `timeout`, `ttl`, `stallTimeout`, `repeat`, `dedup` (including `keep last if active`), **Retention**, `tags`, and the flags `LIFO`, `Durable`, `Manually parked`. |
| **Job stream** | Loaded on demand via **Load stream**. Reads buffered chunks (`GET /jobs/:id/stream?mode=json`) and follows live `job.stream()` SSE chunks (`Last-Event-ID`), with **Stop** / **Refresh**, **Hide**, and **Copy** controls. |
| **Data** | JSON payload. Editable only for a non-Flow job in `waiting`, `prioritized`, or `delayed`. |
| **Result** | Return value of a `completed` job, with copy and JSON download buttons. For an unfinished or failed job with an Observable checkpoint, the card reads **Checkpoint result** and shows the latest durable checkpoint. On an `active` job, **Refresh checkpoint** reloads it. |
| **Deferred failure** | Shown in **Summary** when the SDK set `deferredFailure`: the broker fails the job at its next claim without running it. |
| **Error** | Last failure message, attempt number, timestamp, and copyable stack trace. Shown above **Data** for a `failed` job. |
| **Logs** | Entries as time, colored level, and message. Other shapes fall back to JSON. |
| **Child values** | Resolved return values of a flow parent's children, loaded when you expand the card |
| **Timeline** | State transition history, the 20 latest entries |
| **Backoff schedule** | Projected times of the next retry attempts, up to 10 |

In **Summary**, the job ID, **Processed by**, `customId`, and `uniqueKey` have copy buttons, and `parentId` is a link.

## API calls

| Action | Request |
| --- | --- |
| Look up | `GET /jobs/:id`, or `GET /jobs/custom/:customId` followed by `GET /jobs/:id` |
| Job stream | `GET /jobs/:id/stream?mode=json` when you click **Load stream**, followed by `GET /jobs/:id/stream` SSE with `Last-Event-ID` while the stream is open |
| Result | `GET /jobs/:id/result`, only for a `completed` job whose response carries no `returnvalue` |
| Logs | `GET`, `POST`, and `DELETE /jobs/:id/logs` |
| Child values | `GET /jobs/:id/children` |
| Save data | `PUT /jobs/:id/data` |
| Promote, priority, delay | `POST /jobs/:id/promote`, `PUT /jobs/:id/priority`, `PUT /jobs/:id/delay` |
| Progress, wait | `POST /jobs/:id/progress`, `POST /jobs/:id/wait` |

Job metadata does not poll. It fetches once per lookup, then reloads after an action, a **Logs** refresh, expanding **Child values**, or the end of a wait. Clicking **Load stream** opens an SSE connection only while the job's stream remains open. Lookups are sequence-guarded, so a slow earlier response never overwrites a newer one.

## Limits

::: warning Unsafe mutations are disabled
- An active job allows progress updates only. Bunqueue cannot stop worker code that is already running, so failing, moving, or discarding the job could run its side effects twice.
- **Cancel**, **Delete**, and **Discard** are disabled in every state. Bunqueue has no atomic reverse-dependency check and no expected-state precondition for Discard.
- DLQ retry (`failed`) and completed requeue (`completed`, `retryCompleted`) are disabled. Neither guarantees atomic generation and topology safety, and neither restores flow dependency order.
:::

- **Flow payloads are read-only.** A job with `parentId`, `childrenIds`, or reserved FlowProducer payload keys keeps **Data** locked, because a full-payload write could break the flow topology.
- **Data saves are capped at 10 MiB.** The broker owns the keys `__parentId`, `__parentQueue`, `__childrenIds`, `__flowParentId`, and `__flowParentIds`, so a payload that contains one is rejected.
- **The stack preview is truncated.** **Error** renders at most 100 lines or 262,144 characters of a long stack. **Download JSON** exports the complete stored stack.
- **Backoff times are approximate.** When `backoffConfig.jitter` is set, the server subtracts up to that fraction of each retry delay (`0` disables jitter); otherwise it applies up to +/-50% for exponential backoff and +/-20% for fixed backoff.
- **Timeline keeps 20 entries.** The server stores only the 20 most recent transitions, so older retries drop off.
- **Clearing logs asks first.** **Clear logs** confirms before it calls `DELETE /jobs/:id/logs`.

## Related

- [Add Job](/guide/add-job): where **Clone** sends you, with the form filled in.
- [Jobs Explorer](/guide/jobs): browse and filter the jobs of a queue by state.
- [Job Flows](/guide/flows): the parent and child graph behind **View flow**.
- [DLQ Control](/guide/dlq-control): dead-letter triage for one queue.
