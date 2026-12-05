---
title: Overview
description: Live Bunqueue server health, top loaded queues, and a real-time SSE job activity feed.
---

# Overview

Check server health, inspect the six busiest queues, and watch live job events on one screen. Data refreshes automatically without manual reloads.

**Route:** `/` (press `⌘K` on macOS or `Ctrl+K` on Windows/Linux to open the Command Palette from any screen).

![Overview](../screenshots/overview.png)

## What you see

Overview opens with a connection status banner, two rows of summary cards, the six most loaded queues, and a live event feed.

### Connection banner

| State | Meaning |
| --- | --- |
| **Online** (green dot) | The latest poll reached Bunqueue and displayed numbers are current. |
| **Stale** (amber dot) | The latest poll failed. The last known snapshot stays visible with a relative timestamp and a **Retry** button. |

The subtitle shows the connected host, server uptime, and RSS memory.

### Health and throughput cards

Linked stat cards open the matching operational screen when clicked.

| Card | Metric | Link |
| --- | --- | --- |
| **Error Rate** | Recorded failed jobs divided by recorded processed jobs (red above 5%, shown as a dash with no sample) | None |
| **Failed** | Current failed jobs summed across queues | `/failures` |
| **DLQ** | Current dead-letter entries | `/dlq` |
| **Completed** | Retained completed jobs | None |
| **Active** | Jobs currently running on workers | `/jobs?status=active` |
| **Ready backlog** | Waiting plus prioritized jobs across queues | `/jobs?status=waiting` |
| **Push/sec** and **Pull/sec** | Current rates with process-session totals (`since restart`) | None |
| **Queues** | Total queues with active cron count underneath | `/queues` |

### Queue Health and Recent Activity

Queue Health lists up to **6 queues** ranked worst-first by failed count, then live work (`waiting + prioritized + active`), then completed count, so queues that are busy right now never drop out of view. When the server has more queues, the header reads `busiest 6 of N` and the link becomes **View all N**. Click any row to open `/queues/:name`.

Recent Activity shows the 8 most recent live job events with a status dot, clickable queue name, clickable short Job ID (`/job?id=`), status, and relative timestamp. Short IDs keep the first 4 and last 6 characters (`01a2…fbffa9`): Bunqueue IDs are UUIDv7, so a plain prefix would make jobs created in the same moment look identical. Custom IDs you choose are never abbreviated. Hover any ID for the full value. Click **View All** to open `/logs`.

## Global navigation shortcuts

The dashboard shell exposes four navigation tools across Overview and every other screen:

- Open the Command Palette with `⌘K` or `Ctrl+K` to jump to any page, switch broker nodes, pick the Cyber, Dark, or Light theme, or jump straight to a job ID, custom ID, queue name, or global search query.
- Use clickable parent breadcrumbs in the Topbar when visiting nested routes such as `/queues/:name`, `/metrics/history`, and `/workflows/*`.
- On mobile viewports, tap the active-node pill in the Topbar to check the current profile or open `/settings`.
- Watch the red breaching-alerts badge (`1` to `99+`) beside **Alerts** in the Sidebar whenever browser-local alert rules are firing.

## Controls, options & behavior

Overview is read-only. Click **Retry** on the amber banner to reconnect immediately after a dropped poll.

- Polls `GET /dashboard` and `GET /queues/summary` in parallel on the global refresh interval (default `3000 ms`, configurable in Settings), with at most one request in flight per cycle.
- Pauses polling automatically while the browser tab is hidden, and stops polling on **HTTP 401** until credentials change or you click **Retry**.
- Recent Activity subscribes to `GET /events` using a 250-event ring buffer, an `O(1)` `RollingRateCounter`, demand-driven ~150 ms UI flushes, and a 2,000 ms reconnect backoff (stopping retries on HTTP 401).

::: tip Missing values
A dash (`"-"`) means a metric has not been sampled yet or has a zero denominator (such as Error Rate before any job finishes), not zero.
:::

## Safety & limits

- Queue Health shows at most six rows. When you run more than six queues, the header and the **View all N** link say how many are hidden; open `/queues` to browse the rest.
- When the Bunqueue server is down, the error panel explains that the server is unreachable and links to **Control › Server** to start it.
- Recent Activity does not backfill history. It starts empty when you load `/` and displays only events streamed during the current session.
- Overview contains no mutating controls. Pause, resume, promote, and server lifecycle actions live on dedicated screens.

## Related pages

- [Fleet](/guide/fleet): monitor and switch between multiple Bunqueue brokers and shared PostgreSQL clusters.
- [Queues](/guide/queues): search, sort, pause, and drill into every queue.
- [Live Logs](/guide/logs): filter and pause the full 250-event SSE activity stream.
- [Known Issues](/known-issues): verified boundaries for the dashboard and Bunqueue.
