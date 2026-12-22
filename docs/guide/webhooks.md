---
title: Webhooks
description: Register, enable, disable, and delete the HTTP callbacks that Bunqueue sends for job events, with write-only HMAC secrets.
---

# Webhooks

Register HTTP callback URLs so Bunqueue pushes job lifecycle events to your services as they occur. Open this screen to add a hook, pause it, or check its delivery counts.

**Route:** `/webhooks` · **Needs:** Bunqueue HTTP API

![Webhooks screen with registered endpoints and their events](../screenshots/webhooks.png)

## What you can do

| Task | How |
| --- | --- |
| Register a webhook | Fill the **Add webhook** form: [Register a webhook](#register-a-webhook). |
| Stop or resume deliveries | Flip the **Enabled** switch on the row. It applies at once and keeps the counters. |
| Remove a webhook | Click the trash icon and confirm `Remove webhook for <url>?`. The hook and its counters are deleted permanently. |
| Change a webhook | Remove it and register a new one. There is no edit action for URL, queue, events, or secret. |

Rapid clicks on one **Enabled** switch are coalesced. The row is reconciled with the server even if an intermediate request fails.

### Register a webhook

1. Enter the callback **URL**: `http://` or `https://`, at most 2,048 characters, with no embedded credentials.
2. Optional: enter a **Queue (optional)** name, or leave it blank for all queues. Focusing the field loads the active queue names as suggestions.
3. Optional: enter a **Secret (optional)** to sign deliveries with HMAC. The field is masked.
4. Select one or more event pills. `job.completed` and `job.failed` start selected.
5. Click **Add webhook**.

On success, **URL** and **Secret** clear. The queue and events stay filled so you can add related hooks quickly.

## What you see

A **Live** header sits above the **Add webhook** form and a table of 15 webhooks per page.

| Column | Content |
| --- | --- |
| **URL** | Callback URL, truncated to fit, with the full URL on hover and a copy button |
| **Events** | Subscribed events: `job.pushed`, `job.started`, `job.completed`, `job.failed`, `job.progress` |
| **Queue** | Link to `/queues/:name`, or `all` when the hook watches every queue |
| **Success / Fail** | Running delivery totals. Successes are green, non-zero failures red. |
| **Last** | Relative time of the last successful delivery, with the full date and time on hover |
| **Enabled** | The on or off switch, next to the delete icon |

A rising **Fail** count with **Success** stuck at `0` means the receiver is unreachable or rejects the requests. Check the receiver, then the broker logs in [Server Control](/guide/server).

## API calls

| Action | Request |
| --- | --- |
| List webhooks | `GET /webhooks`, on the global refresh interval (`3000 ms` by default) |
| Queue suggestions | `GET /queues/summary`, once per connection when you focus the queue field |
| Register | `POST /webhooks` with `{ url, events, queue?, secret? }` |
| Enable or disable | `PUT /webhooks/:id/enabled` with `{ enabled }` |
| Remove | `DELETE /webhooks/:id` |

Every request goes to the Bunqueue HTTP API, never to the control agent. Polling stops while the tab is hidden and after an HTTP `401`. There is no SSE stream on this screen.

## Limits

- **The secret is write-only.** The server never returns the HMAC secret and the UI never shows it again. Bunqueue accepts at most 1024 characters.
- **Loopback and private URLs are refused.** Bunqueue rejects `localhost`, `127.0.0.1`, `[::1]`, and private network addresses to prevent SSRF. It also checks DNS at delivery and does not follow 3xx redirects.
- **Retries are automatic.** By default Bunqueue makes up to 3 delivery attempts (`WEBHOOK_MAX_RETRIES`) with a `1000 ms` base delay (`WEBHOOK_RETRY_DELAY_MS`). There is no manual resend.
- **Webhooks are broker-local in PostgreSQL mode.** They live in each broker process, not in shared PostgreSQL storage. Register the hook on every broker that must send callbacks.
- **Writes are pinned to the connection.** Add, toggle, and delete stay bound to the profile that was active when you clicked, so a profile switch cannot apply a stale update.
- **Pagination is client-side.** The table shows 15 rows per page from one full list response.

## Related

- [Alerts](/guide/alerts): browser-local threshold alerts, separate from broker webhooks.
- [Search, Failures & History](/guide/native-operations): Prometheus scrape configuration and Alertmanager rules.
- [Fleet](/guide/fleet): what is shared and what is broker-local in a PostgreSQL cluster.
- [Known Issues](/known-issues): notes on client-side pagination.
