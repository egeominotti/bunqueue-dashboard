---
title: Add Job
description: Enqueue one job or up to 10,000 identical copies with full Bunqueue options including cron/interval repeat, structured backoff, deduplication, and group caps.
---

# Add Job

Enqueue a single job or up to 10,000 identical copies into any queue without writing code, with support for all Bunqueue job options.

**Route:** `/add-job` (supports `?queue=<name>` pre-fill and **Clone** state from [Job Inspector](/guide/job-inspector))

![Add Job](../screenshots/add-job.png)

## What you see

The form has a **Job** card and an **Options** card above a **Count** and **Add job** row. Click **Bulk import** in the header to open [Bulk Add Jobs](/guide/bulk-add) when each job needs a different payload.

### Job card

| Field | Purpose |
| --- | --- |
| **Queue** | Target queue name. Autocompletes from existing queues (polled every 30 s) or creates a new queue on submit. |
| **Job name** | Worker routing name (defaults to `default`, max 256 characters). Separate from the JSON payload and Custom job ID. |
| **Data (JSON)** | Any valid JSON payload (validated inline; max 10 MiB UTF-8 per job). |

### Options card

Every field is optional. Blank inputs and unchecked toggles defer to the server defaults.

| Group | Fields |
| --- | --- |
| **Scheduling & priority** | **Priority** (`-1,000,000` to `1,000,000`; switches to **Group priority** where `0` is highest up to `2,097,151` when Group ID is set), **Delay (ms)** (up to 365 days), **Run at** (local datetime; overrides Delay), **TTL (ms)**. |
| **Retries & timeouts** | **Max attempts** (`1` to `1,000`), **Backoff (ms)**, **Backoff strategy** (`flat`, `fixed`, `exponential`), **Backoff max delay (ms)** (requires `fixed` or `exponential`), **Timeout (ms)**. |
| **Identity & flags** | **Custom job ID** (idempotency key), plus toggles for `removeOnComplete`, `removeOnFail`, `durable`, and `lifo`. |
| **Advanced** | **Tags** (comma-separated), **Group ID**, **Group max size** (atomic pending-job cap; requires Group ID), **Stall timeout (ms)**, **Stack trace limit** (`0` to `10,000`), **Depends on** (comma-separated parent job IDs), **Unique key**, **Dedup TTL (ms)**, and `dedup.extend` / `dedup.replace` toggles. |
| **Repeat** | Structured fields for **Repeat every (ms)**, **Repeat pattern** (cron expression), **Repeat limit**, **Repeat timezone** (IANA), **Repeat start date**, **Repeat end date**, **immediately**, or a **Repeat policy (JSON)** override that also accepts `offset` and `jobId`. |

## What you can do

1. Select an existing queue or type a new name (or arrive via `?queue=` or **Clone**).
2. Edit the JSON payload and fill in any option overrides.
3. Leave **Count** at `1` for a single job, or set `2` to `10,000` to submit identical copies in one bulk request.
4. Click **Add job**. The status line prints the accepted job ID (with a copy button and **Inspect ->** link to `/job?id=...`) or the distinct-ID summary for bulk runs.

::: tip Automatic bulk transport for bulk-only options
Bunqueue's single-job HTTP route (`POST /queues/:q/jobs`) does not forward `groupMaxSize`, `stallTimeout`, `stackTraceLimit`, or `dedup`. Whenever any of those options is set, or when **Count > 1**, the dashboard sends the request through `POST /queues/:q/jobs/bulk` so no option is dropped.
:::

## Controls, options & behavior

### Repeat validation (`RepeatOptions`)

- Provide either `repeat.pattern` (cron expression) or `repeat.every` (positive ms interval up to 365 days), never both.
- Use either the structured Repeat inputs or the raw **Repeat policy (JSON)** box, not both at once.
- `startDate` and `endDate` accept ISO date strings or finite epoch-ms integers. ISO strings normalize to epoch ms, and `endDate` must be greater than or equal to `startDate`.
- Repeating jobs cannot set a top-level **Custom job ID** (`jobId` / `customId`; use `repeat.jobId` in JSON instead) or **Depends on**.

### Deduplication (`dedup`)

- `dedup.ttl`, `dedup.extend`, and `dedup.replace` require a non-empty **Unique key**.
- `dedup.extend` and `dedup.replace` cannot be enabled together, and `dedup.extend` requires **Dedup TTL (ms)**.

::: details Endpoints and payload validation
- Queue autocomplete polls `GET /dashboard/queues` every 30 s.
- Single add (Count = 1 with no bulk-only fields): `POST /queues/:q/jobs`.
- Bulk add (Count > 1 or any of `groupMaxSize`, `stallTimeout`, `stackTraceLimit`, `dedup`): `POST /queues/:q/jobs/bulk`.
- Responses with HTTP `200` and `{ ok: false }` throw errors and display in red next to the submit button.
:::

## Safety & limits

- **Payload size cap:** bulk requests measure the translated UTF-8 JSON envelope before sending and block submissions above **64 MiB** (and single-job payloads above **10 MiB**).
- **Count limit:** whole integer from `1` to `10,000`.
- **Custom ID with Count > 1:** every copy shares the same Custom job ID, so the server deduplicates them (often down to 1 job). The result banner prints the distinct job ID count returned by the server.
- **Rejected flow and compatibility fields:** flow topology keys (`parentId`, `childrenIds`) and non-enforceable compatibility keys (`keepLogs`, `sizeLimit`, `debounceId`, `debounceTtl`) are rejected. Use [Job Flows](/guide/flows) for atomic parent-child graphs.
- **Immediate submit:** clicking **Add job** sends immediately with no confirmation prompt, and a misspelled queue name creates a new queue.

## Related pages

- [Bulk Add Jobs](/guide/bulk-add): import distinct jobs from JSON arrays, NDJSON, or files
- [Job Inspector](/guide/job-inspector): inspect, clone, or wait on an enqueued job
- [Cron Jobs](/guide/cron): manage standalone `/crons` schedules
- [Job Flows](/guide/flows): build atomic parent-child dependency graphs
