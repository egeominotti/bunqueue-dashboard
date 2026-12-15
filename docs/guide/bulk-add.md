---
title: Bulk Add Jobs
description: Import up to 10,000 different jobs into one queue from a JSON array, NDJSON, or a file, validated before anything is sent.
---

# Bulk Add Jobs

Import up to 10,000 different jobs into one queue from a JSON array, newline-delimited JSON (NDJSON), or a file. For one job or identical copies of one payload, use [Add Job](/guide/add-job).

**Route:** `/jobs/bulk-add` (Topbar breadcrumb **Jobs / Bulk Add**) · **Needs:** Bunqueue HTTP API

![Bulk Add screen with the JSON job list and shared options](../screenshots/bulk-add.png)

## What you can do

### Import a batch

1. Pick the input mode, **spec** or **raw**.
2. Paste a JSON array, a single JSON object, or NDJSON with one JSON value per line. Or click **Upload file** (`.json`, `.ndjson`, `.txt`).
3. Choose an existing **Queue** or type a new queue name.
4. Optionally set the fallback **Priority**, **Max attempts**, **Backoff (ms)**, and **Timeout (ms)**.
5. Check the parsed count and the validation message, then click **Import N**.
6. Check the distinct accepted ID count, then open [Jobs Explorer](/guide/jobs) to see the stored jobs.

| Mode | Each item is |
| --- | --- |
| **spec** | An object with `data` plus optional per-job fields. Per-job fields override the form defaults. |
| **raw** | The `data` payload itself. Every job uses the form defaults. |

A **spec** batch with two jobs:

```json
[
  {
    "name": "welcome",
    "data": { "userId": "u-101" },
    "priority": 1,
    "backoff": { "type": "exponential", "delay": 1000, "maxDelay": 30000 }
  },
  {
    "name": "digest",
    "data": { "region": "eu" },
    "repeat": { "pattern": "0 9 * * *", "tz": "UTC", "limit": 30 }
  }
]
```

## What you see

| Card | Content |
| --- | --- |
| **Jobs** | **Upload file**, the JSON or NDJSON editor, the **spec** or **raw** selector, the live parsed count, and validation feedback |
| **Target & defaults** | **Queue** with autocomplete, the four fallback fields, the **Import N** button, and the result counts |

### Fields in `spec` mode

| Field | Rule |
| --- | --- |
| `data` | Required. Any JSON-serializable value, max 10 MiB UTF-8 per job. |
| `name` | Non-empty string, max 256 characters. Defaults to `default`. |
| `priority`, `weight`, `delay`, `maxAttempts`, `timeout`, `ttl`, `timestamp` | Safe integers within server bounds. `weight` is `1` or higher. With a `groupId`, `priority` must be `0` to `2,097,151`. |
| `backoff` | A non-negative number of ms, or `{ "type": string, "delay": number, "maxDelay"?: number, "jitter"?: number }` (`jitter` from `0` to `1`). |
| `repeat` | Full `RepeatOptions`: `pattern` (cron) or `every` (ms), plus optional `limit`, `tz`, `startDate`, `endDate`, `immediately`, `offset`, `jobId`. ISO dates normalize to epoch ms. |
| `jobId`, `customId` | Optional custom identity, max 1,024 characters. Supply one spelling, because conflicting spellings are rejected. |
| `uniqueKey`, `dedup` | `dedup` is `{ ttl?, extend?, replace?, keepLastIfActive? }` and needs `uniqueKey`. `extend` and `replace` are exclusive, and `extend` needs `ttl`. |
| `groupId`, `groupMaxSize` | `groupMaxSize` is `1` or more and needs `groupId`. |
| `stallTimeout`, `stackTraceLimit`, `tags`, `dependsOn` | Bulk metadata. `stackTraceLimit` accepts `0` to `10,000`. |
| `removeOnComplete`, `removeOnFail` | `boolean`, integer `>= -1`, or `{ age?, count?, limit? }` |
| `durable`, `lifo` | Explicit booleans |

A job with `repeat` cannot also set a top-level `jobId` or `customId`, or `dependsOn`.

## API calls

| Action | Request |
| --- | --- |
| Queue autocomplete | `GET /dashboard/queues`, every 30 s |
| Import | One `POST /queues/:q/jobs/bulk` for the whole batch |

The request body is encoded once from the captured JSON (`encodedBulkJobRequest`). A nested `toJSON` or getter cannot change a job between validation and sending.

## Limits

- **Size and count caps.** One import holds at most 10,000 jobs, 10 MiB per job payload, and 64 MiB of input and of request body. A reverse proxy or server can enforce less.
- **Preflight rejects the whole batch.** Unknown options, invalid numbers, duplicate `jobId` or `customId` values, dependency cycles inside the batch, and the flow fields `parentId`, `childrenIds`, and dependency-failure flags fail before any request leaves the browser. Use [Job Flows](/guide/flows) for dependency graphs.
- **Success counts distinct IDs.** The result counts the distinct job IDs the server returns, not the HTTP status. Server-side deduplication can return fewer IDs than items.
- **No automatic retry.** After an ambiguous network failure the first request may already be stored, so the dashboard never resends the batch. Check the queue before you submit again.
- **Loading a file asks first.** A file that would replace text already in the editor needs a confirmation.

## Related

- [Add Job](/guide/add-job): the form for one job or identical copies.
- [Job Flows](/guide/flows): atomic parent-child dependency graphs.
- [Jobs Explorer](/guide/jobs): filter, inspect, and export the jobs of a queue.
- [Testing & Verification](/testing): bulk validation and broker integration tests.
