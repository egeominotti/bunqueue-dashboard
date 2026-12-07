---
title: Search, Failures & History
description: Search jobs across profiles, group recurring failures, read retained minute metrics, and generate Prometheus alert templates.
---

# Search, Failures & History

Four screens that read Bunqueue's native APIs, with no shadow database in the dashboard. Use them to find a job anywhere, triage recurring errors, read past throughput, and set up external monitoring.

**Routes:** `/search`, `/failures`, `/metrics/history`, `/monitoring` · **Needs:** Bunqueue HTTP API, plus the Control agent for `/metrics/history`

![Global search screen with filters and matching jobs](../screenshots/search.png)

## What you can do

| Task | How |
| --- | --- |
| Search jobs across profiles | Open `/search`. Or press `⌘K` or `Ctrl+K`, type a query, and pick **Global search for "..."** to open `/search?text=...`. |
| Reuse a search | Click **Save view** to keep the filters under a name. Click **Scan again** to rerun the scan. |
| Triage recurring errors | Open `/failures` to group failed jobs and DLQ entries by error signature. |
| Read past throughput | Open `/metrics/history`, pick a queue, and choose the `1h`, `24h`, or `7d` window. |
| Set up external monitoring | Open `/monitoring`, then copy or download the generated templates. |

## What you see

### Global search (`/search`)

A bounded live scan over one or more configured connection profiles. It is read-only and never claims or modifies jobs.

- A query matches job ID, custom ID, job name, queue name, tags, and top-level `data.correlationId`.
- Opening a match switches the active profile only after a check that the profile's connection still matches the scan target.
- You can save up to 32 named views in a 32 KiB browser-local budget. A view stores filter preferences only: no bearer tokens, job payloads, or cached results.
- A coverage report lists every error, skipped profile, and cap that was hit.

| Scan bound | Limit |
| --- | --- |
| Queues scanned | `100` |
| Jobs scanned | `5,000` |
| HTTP requests | `100` |
| Wall-clock timeout | `20 s` |
| Matches kept, `25` per page | `5000` |

### Failure signatures (`/failures`)

Scans failed jobs and DLQ entries, then groups the rows by normalized error text and the first stack line.

- Repeated UUIDs and variable whitespace collapse into one signature. Meaningful numbers such as HTTP `404` and `500` stay distinct.
- Each group title shows the observed count and the error message in its original casing, so it matches your logs and code.
- A count describes observations inside one scan window. It is triage evidence, not proof of a root cause. Open an example in [Job Inspector](/guide/job-inspector) for the payload and logs.

### Retained metric history (`/metrics/history`)

Reads Bunqueue's `Queue.getMetrics` minute buckets through the paired Control agent.

- The queue field autocompletes. `?queue=<name>` in the URL, as linked from the queue detail in [Queues](/guide/queues), fills it in and loads that queue.
- A missing minute bucket stays blank (unknown). The screen adds no zeroes, and an idle queue keeps its old tail without synthetic buckets.
- Window totals sum only the buckets returned for the selected range. They are separate from the broker's lifetime counters.
- Bunqueue owns retention through `maxMetricDataPoints`: `20,160` minute buckets by default, and `0` disables it. History survives a restart only with broker persistence enabled.

### External monitoring (`/monitoring`)

| Tab | Generates |
| --- | --- |
| **Prometheus & Alerts** | A scrape configuration (`bunqueue-prometheus.yml`) and alert rules (`bunqueue-alerts.yml`) for Bunqueue's `GET /prometheus` endpoint |
| **Kubernetes HA & KEDA** | A PostgreSQL connection budget, plus `bunqueue-deployment.yaml`, `bunqueue-servicemonitor.yaml`, and `bunqueue-keda-scaledobject.yaml` |

- The output never embeds a dashboard bearer token. With `METRICS_AUTH=true`, the template sets `bearer_token_file` to `/etc/prometheus/secrets/bunqueue-token`. That file must hold a valid `AUTH_TOKENS` secret on the Prometheus host.
- URL validation rejects queries, fragments, embedded credentials, encoded path separators (`%2F`, `%5C`), ambiguous reserved escapes, and control characters that Prometheus cannot preserve.

::: details Alert rules in the template
Each generated expression also carries a `{job="<name>"}` selector for your **Scrape job name**.

| Alert rule | Expression and `for` | Severity |
| --- | --- | --- |
| `BunqueueWaitingBacklog` | `bunqueue_jobs_waiting > 1000` (`5m`) | warning |
| `BunqueueDeadLetterJobs` | `bunqueue_jobs_dlq > 0` (`5m`) | warning |
| `BunqueueRecentFailures` | `increase(bunqueue_jobs_failed_total[5m]) > 0` (`5m`) | warning |
| `BunqueueStorageDegraded` | `bunqueue_storage_degraded == 1` (`1m`) | critical |
| `BunqueueDiskFull` | `bunqueue_storage_disk_full == 1` (`1m`) | critical |
| `BunqueueBackupConsecutiveFailures` | `bunqueue_backup_consecutive_failures >= 3` (`5m`) | critical |
| `BunqueueBackupFailures` | `increase(bunqueue_backup_failures_total[15m]) > 0` (`5m`) | warning |
| `BunqueueQueueMetricsOmitted` | `bunqueue_queue_metrics_omitted > 0` (`5m`) | warning |
:::

Pick the notification mechanism by where it runs:

| Mechanism | Runs in | Use it for |
| --- | --- | --- |
| Prometheus and Alertmanager (`/monitoring`) | External server infrastructure | Production SLOs, paging, and Slack, email, or PagerDuty routing |
| [Webhooks](/guide/webhooks) (`/webhooks`) | The broker process, per Bunqueue node | HTTP callbacks on job lifecycle transitions |
| [Alerts](/guide/alerts) (`/alerts`) | An open browser tab only | Toasts and desktop notifications while you watch |

## API calls

| Action | Request |
| --- | --- |
| Search and failure scans | `GET /dashboard/queues`, `GET /queues/:q/jobs/list`, `GET /queues/:q/dlq`, and `GET /jobs/:id`, per profile and within the scan bounds |
| Metric history | Agent `GET /queue-operations/:q/metrics?target=&type=&start=&end=`, for `completed` and `failed` |
| Queue suggestions on `/metrics/history` | `GET /queues/summary`, once per connection |
| Monitoring templates | None. The templates are generated in the browser. |

No screen here polls. A scan runs when you start it, and metric history loads when you change the queue or the window.

## Limits

- **Scans are bounded.** Live offset pages can move while workers process jobs, so every scan stops at its bounds and reports what it skipped.
- **Failure groups come from scanned matches.** A scan keeps at most 5000 matches and pages them on screen. Signatures are built from those matches, with up to 5 example jobs each, so counts are not broker totals.
- **No history database.** The dashboard stores no metrics of its own and runs no background Prometheus evaluator.
- **Metric history needs the agent.** `/metrics/history` requires a running, matching paired Control agent. With a stopped or mismatched agent, `Queue.getMetrics` history is unavailable.
- **Bearer tokens only.** Bunqueue OSS has no user identities, RBAC roles, or user-attributed audit trails. Those need external infrastructure.

## Related

- [Metrics](/guide/metrics): live 60-second throughput, backlog depth, and operation latency.
- [Alerts](/guide/alerts): browser-local threshold rules.
- [Webhooks](/guide/webhooks): broker-side HTTP event callbacks.
- [Jobs Explorer](/guide/jobs): browse and export the jobs of one queue.
