---
title: Overview
description: Check server health, throughput, latency, and the six busiest queues, and watch live job events on one screen.
---

# Overview

Check server health, throughput, and the six busiest queues, and watch live job events. It is the home screen and it refreshes on its own.

**Route:** `/` · **Needs:** Bunqueue HTTP API · **Keys:** `j`/`k` or arrow keys select a queue, `Enter` open, `d` DLQ

![Overview screen with throughput, latency, totals, and the queue table](../screenshots/overview.png)

## What you can do

| Task | How |
| --- | --- |
| Confirm the data is current | Look for **Live** in the header strip. **Stale** means the latest poll failed. |
| Reconnect after a failed poll | Click **Retry** on the amber banner. |
| Open a queue | Click its name, double-click its row, or select it and press `Enter`. It opens `/queues/:name`. |
| Open a queue's dead letters | Select the row and press `d`. It opens `/dlq?queue=<name>`. |
| Drill into a total | Click **Failed** (`/failures`), **Wait** (`/jobs?status=waiting`), **Active** (`/jobs?status=active`), **DLQ** (`/dlq`), or **Queues** (`/queues`). |
| Inspect a recent job | Click its id in **Recent Activity**. It opens `/job?id=`. |
| Open the full event stream | Click **View All** in **Recent Activity**. It opens `/logs`. |

## What you see

| Area | Content |
| --- | --- |
| Header strip | Host, **Live** or **Stale**, **Done** (retained completed jobs), **Failed** (summed across queues), and **Queues** with the cron count. Then the refresh interval, uptime, and RSS memory. |
| **CLUSTER** | With PostgreSQL storage, online brokers out of all brokers. It links to `/fleet`. |
| **THROUGHPUT** | Push (`▲`), complete (`✓`), and fail (`✗`) rates per second, the recent peak, and a sparkline. |
| **LATENCY (ms)** | `p50`, `p95`, and `p99` for **Push**, **Pull**, and **Ack**, a **Heap** bar, and `% OK`. |
| **TOTALS** | **Wait** (waiting plus prioritized jobs), **Active**, **Delay**, and **DLQ** across queues, plus the worker count. |
| **Queues** | Up to 6 queues with **State** (`RUNNING` or `PAUSED`), **Wait**, **Prio**, **Active**, **Done**, **Failed**, and a **Load** bar. |
| **Recent Activity** | The 8 most recent live job events: status dot, queue, job id, status, and relative time. |

- **Stale.** The last snapshot stays visible, with its age, until a poll succeeds.
- **Heap.** The JavaScript heap of the Bunqueue process as a share of its resident memory (RSS). Bun reports a heap total that is not a capacity limit, so the bar shows size, not pressure.
- **`% OK`.** The inverse of the error rate, which is recorded failed jobs divided by recorded processed jobs. It turns red when the error rate is above 5%.
- **Queue order.** Worst first: by failed count, then live work (`waiting + prioritized + active`), then completed count. A queue that is busy now never drops out of view.
- **More than 6 queues.** The header reads `busiest 6 of N` and the link becomes **View all N**.
- **Short job ids.** Generated ids show their first 4 and last 6 characters (`01a2…fbffa9`). Bunqueue ids are UUIDv7, so a plain prefix would make jobs created in the same moment look identical. Custom ids are never shortened; hover an id for the full value.

### On every screen

| Tool | What it does |
| --- | --- |
| Command Palette (`⌘K` on macOS, `Ctrl+K` on Windows and Linux) | Jumps to any page, switches broker node, or picks the Cyber, Dark, or Light theme. Also opens a job id, custom id, queue name, or global search. |
| Quick views (`1` to `8`) | Overview, Queues, Workers, Crons, DLQ, Activity, Workflows, Nodes. |
| Breadcrumbs | Parent links in the top bar on nested routes such as `/queues/:name`, `/metrics/history`, and `/workflows/*`. |
| Active-node pill | On mobile, shows the current profile in the top bar. Tap it to open `/settings`. |
| **Alerts** badge | A red count (`1` to `99+`) in the sidebar while browser-local alert rules are breaching. |

## API calls

| Action | Request |
| --- | --- |
| Health, totals, latency | `GET /dashboard`, on the global refresh interval (`3000 ms` by default) |
| Queue table and failed total | `GET /queues/summary`, in parallel with `GET /dashboard` |
| Recent Activity | `GET /events`, one Server-Sent Events stream |

At most one poll is in flight per cycle. Polling stops while the tab is hidden and after an HTTP `401`, until credentials change or you click **Retry**.

The event stream keeps a 250-event buffer and updates the list about every 150 ms. It reconnects after 2,000 ms, backs off to at most 16 s after repeated failures, and stops retrying on an HTTP `401`.

## Limits

- **Read-only screen.** Overview has no mutating controls. Pause, resume, promote, and server lifecycle actions live on their own screens.
- **Six queues at most.** The table is a summary of the busiest queues. Open `/queues` for the rest.
- **No event history.** **Recent Activity** starts empty when you load `/` and shows only events streamed in this session.
- **Server down.** When Bunqueue is not running, the page offers **Start Bunqueue** or a link to connect to another server.
- **A dash is not zero.** It means a metric has no sample yet or has a zero denominator, such as `% OK` before any job finishes.

## Related

- [Fleet](/guide/fleet): monitor and switch between several brokers and shared PostgreSQL clusters.
- [Queues](/guide/queues): search, sort, pause, and open every queue.
- [Live Logs](/guide/logs): filter and pause the full 250-event activity stream.
- [Known Issues](/known-issues): verified boundaries of the dashboard and Bunqueue.
