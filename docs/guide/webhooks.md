---
title: Webhooks
description: Register, enable, disable, and delete Bunqueue HTTP job-event webhooks with write-only HMAC secrets, queue deep-links, and automatic broker retries.
---

# Webhooks

Register HTTP callback URLs so Bunqueue pushes job lifecycle events to your endpoints as they occur, without polling from your services.

**Route:** `/webhooks`

![Webhooks](../screenshots/webhooks.png)

## What you see

A **Live** header sits above the **Add webhook** form and a client-paginated table (15 rows per page) listing every registered callback.

| Column | Content |
| --- | --- |
| **URL** | Target endpoint URL (truncated to fit, full URL on hover) with a copy button. |
| **Events** | Subscribed event pills (`job.pushed`, `job.started`, `job.completed`, `job.failed`, `job.progress`). |
| **Queue** | Clickable link to `/queues/:name`, or `all` when watching every queue. |
| **Success / Fail** | Running delivery totals (green successes, red non-zero failures). |
| **Last** | Relative timestamp of the latest delivery attempt (full date/time on hover). |
| **Enabled** | Active toggle switch and delete icon. |

## What you can do

### Register a webhook

1. Enter an external callback **URL** (required, max 2,048 characters).
2. Optionally choose a **Queue** (focusing the input loads an autocomplete datalist of active queues; leave blank for all queues).
3. Optionally provide an HMAC signing **Secret** (masked, write-only).
4. Pick one or more event pills (`job.completed` and `job.failed` start selected).
5. Click **Add webhook**. URL and Secret clear on success while Queue and Events stay populated so you can add related hooks quickly.

### Enable, disable, or remove a webhook

- Flip the **Enabled** switch on any row to stop or resume deliveries immediately without clearing its counters. Rapid clicks on the same row are coalesced and reconciled with the server even if an intermediate request fails.
- Click the trash icon and confirm (`Remove webhook for <url>?`) to delete a hook permanently along with its counters.

::: tip Troubleshooting failing webhooks
A rising **Fail** counter with **Success** stuck at `0` means the receiving service is unreachable or rejecting requests. Bunqueue retries deliveries automatically; inspect your receiver and broker logs in [Server Control](/guide/server).
:::

## Controls, options & behavior

- **No edit action:** to change a webhook's URL, queue, events, or secret, remove it and create a new one.
- **Write-only secret:** the HMAC signing secret is never returned by the server or shown again in the UI.
- **Automatic broker retries:** Bunqueue performs delivery retries internally, defaulting to **3 retries** with a **1,000 ms** base delay (`WEBHOOK_MAX_RETRIES`, `WEBHOOK_RETRY_DELAY_MS`). Manual resend is not provided.
- **Broker-local in PostgreSQL mode:** webhooks live per broker process, not in shared PostgreSQL storage. Register hooks on each broker that needs to emit callbacks (see [Fleet](/guide/fleet)).

::: details Endpoints and polling
- Uses the Bunqueue HTTP API directly (never the control agent):
  - `GET /webhooks` (polled on the global refresh interval, default 3 s; pauses when hidden or on HTTP 401; no SSE)
  - `POST /webhooks` (`{ url, events, queue?, secret? }`)
  - `PUT /webhooks/:id/enabled` (`{ enabled }`)
  - `DELETE /webhooks/:id`
- Focusing the Queue input fetches `GET /queues/summary` once per connection scope for autocomplete suggestions.
- Pagination is client-side at 15 rows per page.
:::

## Safety & limits

- **Loopback and private URLs blocked:** Bunqueue refuses loopback (`localhost`, `127.0.0.1`, `[::1]`) and private network callback URLs to prevent SSRF.
- **Guarded writes:** add, toggle, and delete actions are pinned to the active connection scope so profile switches cannot apply stale updates.

## Related pages

- [Alerts](/guide/alerts): browser-local threshold alerts (separate from broker webhooks)
- [Search, Failures & History](/guide/native-operations): Prometheus scrape configuration and Alertmanager rules
- [Fleet](/guide/fleet): shared vs broker-local boundaries in PostgreSQL clusters
- [Known Issues](/known-issues): client-side pagination notes
