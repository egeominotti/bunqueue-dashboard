---
title: Add Job
description: Enqueue one job, or up to 10,000 identical copies, into any queue with the full set of Bunqueue job options.
---

# Add Job

Enqueue one job, or up to 10,000 identical copies, into any queue without writing code. For jobs with different payloads, use [Bulk Add Jobs](/guide/bulk-add).

**Route:** `/add-job` (accepts `?queue=<name>`, and **Clone** state from [Job Inspector](/guide/job-inspector)) · **Needs:** Bunqueue HTTP API

![Add Job screen with queue, payload, and retry options](../screenshots/add-job.png)

## What you can do

1. Pick an existing **Queue** or type a new name. `?queue=` and **Clone** fill it in for you.
2. Set **Job name**, edit **Data (JSON)**, and fill in any option you want to override.
3. Leave **Count** at `1` for one job, or set `2` to `10,000` to send identical copies in one bulk request.
4. Click **Add job**.

The result line shows the accepted job ID with a copy button and an **Inspect →** link to `/job?id=...`. A bulk run shows the number of distinct job IDs instead. **Bulk import** in the header opens [Bulk Add Jobs](/guide/bulk-add).

## What you see

A **Job** card and an **Options** card sit above the **Count** field and the **Add job** button.

| Job card field | Purpose |
| --- | --- |
| **Queue** | Target queue. It autocompletes from the first `500` existing queues and says so when the server has more. A new name creates the queue on submit. |
| **Job name** | Name workers route on, separate from the payload and **Custom job ID**. Defaults to `default`, max 256 characters. |
| **Data (JSON)** | Any valid JSON, validated inline. Max 10 MiB UTF-8 per job. |

Every option is optional. A blank input or an unchecked toggle defers to the server default.

| Option | Rule |
| --- | --- |
| **Priority** | `-1,000,000` to `1,000,000`. With a **Group ID** it becomes **Group priority**, `0` (highest) to `2,097,151`. |
| **Weight** | Positive integer (`1` or higher) for weighted rate and concurrency cost units. |
| **Delay (ms)**, **Run at** | Up to 365 days. **Run at** is a local date and time and overrides **Delay (ms)**. |
| **TTL (ms)** | Up to 365 days |
| **Max attempts** | `1` to `1,000` |
| **Backoff (ms)**, **Backoff strategy** | Strategy is `flat`, `fixed`, or `exponential` (or a cloned custom strategy name). |
| **Backoff max delay (ms)**, **Backoff jitter (0-1)** | Both require a non-flat backoff strategy. `0` disables jitter for deterministic retries. |
| **Timeout (ms)**, **Stall timeout (ms)** | Up to 24 hours, like both backoff delay fields |
| **Custom job ID** | Idempotency key for the job |
| Toggles | `removeOnComplete`, `removeOnFail`, `durable`, `lifo` |
| **Keep completed / failed count and age (s)** | Structured `KeepJobs` retention (`{ count?, age? }`). Do not combine with the matching immediate-removal toggle. |
| **Tags**, **Depends on** | Comma-separated lists. **Depends on** takes parent job IDs. |
| **Group ID**, **Group max size** | **Group ID** holds up to 256 characters. **Group max size** is an atomic cap on pending jobs and needs a **Group ID**. |
| **Stack trace limit** | `0` to `10,000` |
| **Unique key**, **Dedup TTL (ms)** | Deduplication, with the `dedup.extend`, `dedup.replace`, and `dedup.keepLastIfActive` toggles |

### Repeat

Fill the structured fields **Repeat every (ms)**, **Repeat pattern**, **Repeat limit**, **Repeat timezone** (IANA), **Repeat start date**, **Repeat end date**, and **immediately**. Or write a **Repeat policy (JSON)**, which also accepts `offset` and `jobId`.

- Set `repeat.pattern` (a cron expression) or `repeat.every` (a positive interval in ms, up to 365 days), never both.
- Use the structured fields or the JSON box, not both.
- `startDate` and `endDate` accept ISO date strings or epoch-ms integers. ISO strings normalize to epoch ms, and `endDate` must not be before `startDate`.
- A repeating job cannot set **Custom job ID** or **Depends on**. Put the ID in `repeat.jobId` in the JSON box.

### Deduplication

- `dedup.ttl`, `dedup.extend`, `dedup.replace`, and `dedup.keepLastIfActive` need a non-empty **Unique key**.
- `dedup.extend` and `dedup.replace` cannot both be on, and `dedup.extend` needs **Dedup TTL (ms)**.

## API calls

| Action | Request |
| --- | --- |
| Queue autocomplete | `GET /dashboard/queues`, every 30 s |
| Add one job | `POST /queues/:q/jobs`, when **Count** is `1` and no bulk-only option is set |
| Add through the bulk route | `POST /queues/:q/jobs/bulk`, when **Count** is above `1` or a bulk-only option is set |

The bulk-only options are `groupMaxSize`, `stallTimeout`, `stackTraceLimit`, and `dedup`. The single-job route does not forward them, so the dashboard switches routes and no option is dropped. An HTTP `200` with `{ ok: false }` counts as an error and shows in red next to the button.

## Limits

- **No confirmation.** **Add job** sends at once, and a misspelled queue name creates a new queue.
- **Size caps.** A payload above 10 MiB is blocked. A bulk request is measured as UTF-8 JSON before sending and blocked above 64 MiB.
- **Count is `1` to `10,000`.** Only whole integers are accepted.
- **Custom job ID with a Count above 1.** Every copy shares the ID, so the server deduplicates them, often down to one job. The result shows the distinct ID count the server returned.
- **Flow and compatibility fields are rejected.** `parentId` and `childrenIds` define flow topology, and `keepLogs`, `sizeLimit`, `debounceId`, and `debounceTtl` cannot be enforced. Use [Job Flows](/guide/flows) for parent-child graphs.

## Related

- [Bulk Add Jobs](/guide/bulk-add): import different jobs from a JSON array, NDJSON, or a file.
- [Job Inspector](/guide/job-inspector): inspect, clone, or wait on the job you added.
- [Cron Jobs](/guide/cron): manage standalone `/crons` schedules.
- [Job Flows](/guide/flows): build atomic parent-child dependency graphs.
