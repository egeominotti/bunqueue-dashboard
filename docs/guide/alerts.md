---
title: Alerts
description: Create browser-local threshold rules on queue counts, error rate, and P99 latency, with a sidebar breach count and desktop notifications.
---

# Alerts

Evaluate queue and latency thresholds live in your browser. Breaches show as a count on the sidebar, an in-app toast, and optionally a desktop notification, while a dashboard tab is open.

**Route:** `/alerts` · **Needs:** Bunqueue HTTP API

![Alerts screen with threshold rules and their current state](../screenshots/alerts.png)

## What you can do

| Task | How |
| --- | --- |
| Create a rule | Click **+ Create Alert Rule**: [Create a rule](#create-a-rule). |
| Get desktop notifications | Click **Enable desktop notifications** in the header, when your browser supports and allows it. |
| Turn a rule on or off | Flip its switch under **Alert Rules**. |
| Delete a rule | Click its trash icon and confirm. |
| Spot a breach from any page | Watch the red count on the **Alerts** link in the sidebar. |

### Create a rule

1. Click **+ Create Alert Rule** and enter a descriptive **Name**.
2. Pick a **Metric** and a comparison **Operator**.
3. Enter the **Threshold**.
4. Optional: enter one exact queue name in **Queue (optional)**.
5. Click **Save rule**.

| Metric | Threshold | Scope |
| --- | --- | --- |
| Counts: `waiting jobs`, `failed jobs`, `DLQ size` | Whole number of jobs | All queues, or one exact queue |
| `error rate` | Percentage (`%`), 0 to 100 | All queues, or one exact queue |
| `p99 latency` | Milliseconds | Global only. P99 latency is a server metric, not a per-queue one. |

Active breaches appear under **Triggered Alerts** and update the sidebar badge automatically.

## What you see

| Element | Content |
| --- | --- |
| Sidebar badge | A live red count (`1` to `99+`) on the **Alerts** link, visible from every page while an enabled rule breaches |
| **Triggered Alerts** | Every active breach: **Rule**, **Condition**, **Queue** (`All queues` or the exact name), **Current** value, and **Since** |
| **Alert Rules** | Every saved rule, with its on or off switch and a delete icon |

Status banners separate a healthy evaluation from loading and from a failed poll:

| State | Meaning |
| --- | --- |
| **Checking** | Enabled rules exist, but the first metric sample for the active connection has not arrived. |
| **Degraded** | Metric polling failed. Results may be stale and must not be read as an all-clear. |
| **No triggered alerts** | An all-clear only when enabled rules exist and the header **Live** dot is on. |

## API calls

| Action | Request |
| --- | --- |
| Evaluate rules | `GET /dashboard`, every 15 s while a rule is enabled |
| Count and error-rate rules | `GET /queues/summary`, in the same tick |
| DLQ rules | `GET /dashboard/queues`, in the same tick |

Rules are stored in this browser's `localStorage`. Saving a rule sends nothing to Bunqueue.

## Limits

::: warning Browser-local only, not away-from-desk paging
Rules evaluate only while at least one dashboard tab is open, backgrounded tabs included. Closing the browser stops evaluation completely. For production paging, Slack, or email, export Prometheus and Alertmanager rules from **Monitoring setup** (`/monitoring`) or use broker-side [Webhooks](/guide/webhooks).
:::

- **No external delivery.** Bunqueue OSS has no built-in Alertmanager, email, or Slack backend, so this screen never claims to send external notifications. Breaches raise in-app toasts, plus desktop notifications when the browser permission is `granted`.
- **Rules do not sync.** They stay in this browser and are not shared with Bunqueue or with other browsers.
- **Queue names must match exactly.** A queue-scoped rule needs the exact queue name. Check it on [Queues](/guide/queues).
- **Breaches do not cross servers.** Switching connection profile or bearer token drops the previous server's breaches at once.
- **Read-only.** Evaluation never changes queues or jobs.
- **Tested end to end.** `e2e/monitoring.e2e.ts` enqueues a job into an isolated queue on a real broker, saves a `Waiting >= 1` rule, checks the triggered row, and removes the rule.

## Related

- [Search, Failures & History](/guide/native-operations): export production Prometheus scrape configs and Alertmanager rules at `/monitoring`.
- [Webhooks](/guide/webhooks): broker-side HTTP callbacks for job lifecycle events.
- [Metrics](/guide/metrics): live throughput, backlog depth trend, and P99 latency.
- [Testing & Verification](/testing): how alert rules are verified in `e2e/monitoring.e2e.ts`.
