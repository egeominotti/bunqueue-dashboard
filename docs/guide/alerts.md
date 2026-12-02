---
title: Alerts
description: Create browser-local threshold rules with live sidebar breach counts, explicit checking and degraded states, and desktop notifications.
---

# Alerts

Evaluate queue and latency thresholds live in your browser, see active breach counts in the Sidebar badge, and trigger in-app toasts or desktop notifications while a dashboard tab is open.

**Route:** `/alerts`

::: warning Browser-local only (not away-from-desk paging)
Rules evaluate only while at least one dashboard tab is open (including backgrounded tabs). Closing the browser stops evaluation completely. For production paging, Slack, or email routing, export Prometheus/Alertmanager rules from [Monitoring setup](/guide/native-operations) (`/monitoring`) or use broker-side [Webhooks](/guide/webhooks).
:::

## What you see

- Whenever one or more enabled rules breach, the **Alerts** link in the Sidebar displays a live red count (`1-99+`) visible from every page.
- Status banners separate healthy evaluations from initial loading and failed polls (see [Reading states accurately](#reading-states-accurately)).
- **Triggered Alerts** lists every active breach with **Rule**, **Condition**, **Queue** (`All queues` or exact queue name), **Current** measured value, and **Since** relative time.
- **Alert Rules** lists all saved rules with enable/disable switches and confirmed deletion.

## What you can do

1. Click **+ Create Alert Rule** and enter a descriptive name.
2. Pick a **metric**, comparison **operator**, and **threshold**:
   - Count metrics (such as waiting, failed, or DLQ jobs) use whole numbers and can optionally target one exact queue name.
   - Error rate uses a percentage (`%`) and can optionally target a queue.
   - P99 latency is a global server metric and cannot be scoped to a single queue.
3. Click **Save rule**. Active breaches appear under **Triggered Alerts** and update the Sidebar badge automatically.
4. Click **Enable desktop notifications** in the header (when supported and allowed by your browser) to show OS notifications alongside in-app toasts.
5. Toggle any rule on or off, or delete it after confirmation.

## Reading states accurately

| State | What it means |
| --- | --- |
| **Checking** | Enabled rules exist, but the first metric sample for the active connection has not arrived yet. |
| **Degraded** (offline banner) | Metric polling failed; rule results may be stale and **must not** be treated as an all-clear. |
| **No triggered alerts** | Meaningful all-clear **only** when enabled rules exist and the header **Live** dot is active. |

Switching connection profiles or bearer tokens invalidates prior-server breaches immediately so alerts from Server A never display under Server B.

## Controls, options & behavior

- Rules persist locally in this browser (`localStorage`) and do not sync to Bunqueue or other browsers.
- Breaches raise in-app toasts and, when browser notification permission is `granted`, desktop notifications.
- `e2e/monitoring.e2e.ts` tests live evaluation end-to-end against a real broker by enqueueing a job into an isolated queue, saving a `Waiting >= 1` rule, verifying the triggered row, and removing the rule (see [Testing & Verification](/testing)).

## Safety & limits

- Bunqueue OSS has no built-in Alertmanager, email, or Slack backend. This screen intentionally never claims to send external notifications.
- Queue-scoped rules require an exact queue name match; verify the name on [Queues](/guide/queues).
- Alert evaluation is read-only and never mutates queues or jobs.

## Related pages

- [Search, Failures & History](/guide/native-operations): export production Prometheus scrape configs and Alertmanager alert rules (`/monitoring`).
- [Webhooks](/guide/webhooks): configure broker-side HTTP callbacks for job lifecycle events.
- [Metrics](/guide/metrics): inspect live throughput, backlog depth trends, and P99 latency.
- [Testing & Verification](/testing): see how alert rules are verified in `e2e/monitoring.e2e.ts`.
