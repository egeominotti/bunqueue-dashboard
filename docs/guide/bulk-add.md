---
title: Bulk Add Jobs
description: Import up to 10,000 distinct Bunqueue jobs from a JSON array, NDJSON, or file with full RepeatOptions, structured backoff, and single-pass validation.
---

# Bulk Add Jobs

Import up to 10,000 distinct jobs into one queue from a JSON array, newline-delimited JSON (NDJSON), or a file. Use [Add Job](/guide/add-job) to submit a single job or identical copies of one payload.

**Route:** `/jobs/bulk-add` (Topbar breadcrumb: **Jobs / Bulk Add**)

## What you see

The screen has two cards:

- **Jobs input (left):** mode selector (**spec** vs **raw**), file picker, JSON/NDJSON editor, and live parsed count and validation feedback.
- **Target & defaults (right):** queue picker (with autocomplete or a new queue name), optional fallback **Priority**, **Max attempts**, **Backoff (ms)**, **Timeout (ms)**, and the submit row with result counts.

## What you can do

1. Pick an input mode:
   - **spec:** each item is an object containing `data` and optional per-job fields (which override form defaults).
   - **raw:** each item is stored directly as the job's `data` payload using form defaults.
2. Paste a JSON array, paste NDJSON (one JSON value per line), or load a file from disk.
3. Choose an existing queue or type a new queue name, optionally enter defaults, and submit.
4. Check the distinct accepted ID count, then inspect the stored jobs in [Jobs Explorer](/guide/jobs).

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

## Controls, options & behavior

### Supported `spec` fields

| Field(s) | Validation rules |
| --- | --- |
| `data` | Required in `spec` mode; any JSON-serializable value (max 10 MiB UTF-8 per job). |
| `name` | Non-empty string (max 256 characters); defaults to `default`. |
| `priority`, `delay`, `maxAttempts`, `timeout`, `ttl`, `timestamp` | Safe integers within server bounds. When `groupId` is set, `priority` must be between `0` and `2,097,151`. |
| `backoff` | Non-negative ms number or `{ "type": "fixed" \| "exponential", "delay": number, "maxDelay"?: number }`. |
| `repeat` | Full `RepeatOptions`: `pattern` (cron) or `every` (ms), plus optional `limit`, `tz`, `startDate`, `endDate`, `immediately`, `offset`, `jobId`. ISO dates normalize to epoch ms. Cannot be combined with top-level `jobId`/`customId` or `dependsOn`. |
| `jobId` / `customId` | Optional custom identity (supply one spelling; conflicting spellings are rejected; max 1,024 characters). |
| `uniqueKey`, `dedup` | `dedup` (`{ ttl?, extend?, replace? }`) requires `uniqueKey`; `extend` and `replace` are mutually exclusive; `extend` requires `ttl`. |
| `groupId`, `groupMaxSize` | `groupMaxSize` (`>= 1`) requires `groupId`. |
| `stallTimeout`, `stackTraceLimit`, `tags`, `dependsOn` | Bulk metadata; `stackTraceLimit` accepts `0` to `10,000`. |
| `removeOnComplete`, `removeOnFail`, `durable`, `lifo` | Explicit booleans. |

::: details Endpoints and single-pass encoding
- Queue autocomplete polls `GET /dashboard/queues` every 30 s.
- Sends a single `POST /queues/:q/jobs/bulk` request using single-pass captured-JSON encoding (`encodedBulkJobRequest`), preventing nested `toJSON` or getter mutations between validation and transmission.
:::

## Safety & limits

- **Size and count limits:** max **10,000 jobs** per import, **10 MiB** per job payload, and **64 MiB** on both input bytes and serialized request body. Reverse proxies or servers may enforce smaller limits.
- **Strict preflight rejection:** unknown options, invalid numbers, duplicate batch `jobId`/`customId` values, intra-batch dependency cycles, and unsafe flow/DAG fields (`parentId`, `childrenIds`, dependency-failure flags) fail validation before any request leaves the browser. Use [Job Flows](/guide/flows) for dependency graphs.
- **Distinct ID reporting:** success counts reflect distinct job IDs returned by the server rather than the HTTP status alone. Server-side deduplication can produce fewer distinct IDs than input items.
- **No automatic retries:** after an ambiguous network failure, the dashboard never transparently retries the batch. Check the queue before submitting again.

## Related pages

- [Add Job](/guide/add-job): interactive form for one job or identical copies
- [Job Flows](/guide/flows): atomic parent-child dependency DAGs
- [Jobs Explorer](/guide/jobs): filter, inspect, and export jobs in a queue
- [Testing & Verification](/testing): bulk validation and broker integration tests
