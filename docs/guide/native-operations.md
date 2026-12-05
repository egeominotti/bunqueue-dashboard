---
title: Search, Failures & History
description: Run bounded cross-profile job scans, group failure signatures, read retained minute buckets, and export Prometheus alert templates.
---

# Search, Failures & History

Query Bunqueue's native read APIs without a separate shadow database: search jobs across profiles, cluster recurring failure signatures, inspect retained minute metrics, and generate Prometheus/Alertmanager configuration.

**Routes:** `/search`, `/failures`, `/metrics/history`, and `/monitoring`.

::: tip Quick jump from the Command Palette
Press `⌘K` or `Ctrl+K`, type any query, and pick **Global search for "..."** to jump straight to `/search?text=...`.
:::

## Global search (`/search`)

Run bounded live scans across one or more configured connection profiles using Bunqueue's read-only `GET /queues/:q/jobs/list` endpoint. Scans never claim or modify jobs.

- Queries match Job ID, custom ID, job name, queue name, tags, and top-level `data.correlationId`.
- Opening a match switches the active profile only after verifying that the profile's connection still matches the scan target.
- Save up to **32 named views** within a **32 KiB** browser-local storage budget. Saved views store filter preferences only (no bearer tokens, job payloads, or cached results).

Live offset pages can move while workers process jobs, so every scan enforces strict budgets and prints a coverage report listing any errors, skipped profiles, or caps hit:

| Bound | Limit |
| --- | --- |
| Queues scanned | `100` |
| Jobs scanned | `5,000` |
| HTTP requests | `100` |
| Wall-clock timeout | `20 s` |
| Displayed matches | `500` |

## Failure signatures (`/failures`)

Scans failed jobs and DLQ entries, grouping rows by normalized error text and the first stack line.

- Repeated UUIDs and variable whitespace collapse into shared signatures, while meaningful numbers such as HTTP `404` and `500` remain distinct.
- Each group title shows the observed count and the error message with its original casing, so it matches the text in your logs and code.
- Counts describe observations inside that scan window and serve as triage evidence rather than root-cause proof. Open examples in [Job Inspector](/guide/job-inspector) to read full payloads and logs.

## Retained metric history (`/metrics/history`)

Reads Bunqueue's native `Queue.getMetrics` minute buckets through the paired managed control agent.

- Pick a queue (with `<datalist>` autocomplete) and a `1h`, `24h`, or `7d` window. Passing `?queue=<name>` in the URL (as linked from [Queue Detail](/guide/queues)) pre-fills and loads that queue automatically.
- Missing minute buckets remain blank (**unknown**) rather than fabricated zeroes, and idle queues keep old tails without generating synthetic zero buckets.
- Window totals sum only the returned buckets in the selected range, kept separate from the broker's lifetime terminal counters.
- Bunqueue owns retention via `maxMetricDataPoints` (default `20,160` minute buckets; `0` disables retention). History survives restarts only when broker persistence is enabled.

## External monitoring (`/monitoring`)

Generates copy-ready **Prometheus scrape configuration** and **Alertmanager alert rule templates** for Bunqueue's `/metrics` endpoint.

- Output never embeds dashboard bearer tokens. With `METRICS_AUTH=true`, the template points Prometheus at `bearer_token_file` (`/etc/prometheus/secrets/bunqueue-token`) containing a valid Bunqueue `AUTH_TOKENS` secret on the Prometheus host.
- URL validation rejects queries, fragments, embedded credentials, encoded path separators (`%2F`, `%5C`), ambiguous reserved escapes, and control characters that Prometheus cannot preserve.

Alert rule templates exported by the dashboard for Bunqueue:

| Alert rule | Expression | Severity |
| --- | --- | --- |
| `BunqueueWaitingBacklog` | `bunqueue_jobs_waiting > 1000` (`5m`) | warning |
| `BunqueueDeadLetterJobs` | `bunqueue_jobs_dlq > 0` (`5m`) | warning |
| `BunqueueRecentFailures` | `increase(bunqueue_jobs_failed_total[5m]) > 0` (`5m`) | warning |
| `BunqueueStorageDegraded` | `bunqueue_storage_degraded == 1` (`1m`) | critical |
| `BunqueueDiskFull` | `bunqueue_storage_disk_full == 1` (`1m`) | critical |
| `BunqueueBackupConsecutiveFailures` | `bunqueue_backup_consecutive_failures >= 3` (`5m`) | critical |
| `BunqueueBackupFailures` | `increase(bunqueue_backup_failures_total[15m]) > 0` (`5m`) | warning |
| `BunqueueQueueMetricsOmitted` | `bunqueue_queue_metrics_omitted > 0` (`5m`) | warning |

## Notification and monitoring scopes

| Mechanism | Execution scope | Best used for |
| --- | --- | --- |
| **Prometheus + Alertmanager** (`/monitoring`) | External server infrastructure | Production SLOs, paging, Slack/email/PagerDuty routing |
| **Webhooks** (`/webhooks`) | Broker-local process (per node in Bunqueue) | Event-driven HTTP callbacks on job lifecycle transitions |
| **Alerts** (`/alerts`) | Open browser tab only | Desk-side toasts and desktop notifications while watching |

## Safety & limits

- The dashboard does not store its own historical metrics database or run a background Prometheus evaluator.
- `/metrics/history` requires a running, matching paired control agent; a stopped or mismatched agent makes client-only `Queue.getMetrics` history unavailable.
- Bunqueue OSS uses bearer tokens only. User identities, RBAC roles, and user-attributed audit trails require external infrastructure.

## Related pages

- [Metrics](/guide/metrics): watch live 60-second throughput, backlog depth, and operation latency telemetry.
- [Alerts](/guide/alerts): configure browser-local threshold rules.
- [Webhooks](/guide/webhooks): manage broker-side HTTP event callbacks.
- [Jobs Explorer](/guide/jobs): browse and export jobs inside a single queue.
