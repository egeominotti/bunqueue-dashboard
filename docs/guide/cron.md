---
title: Cron Jobs
description: Schedule repeatable jobs with Bunqueue cron expressions, preset chips, timezone and priority controls, structured backoff, and confirmed deletion.
---

# Cron Jobs

Create and manage repeatable job schedules backed by Bunqueue and Bun's native cron parser, with explicit last-writer-wins confirmation and full spawned-job configuration.

**Route:** `/cron` (alias `/cron-manager`).

![Cron Jobs](../screenshots/cron.png)

## What you see

At the top is the **Create schedule via upstream upsert** form. Below it, a live table lists every registered schedule at 15 rows per page:

| Column | Content |
| --- | --- |
| **Name** | Unique schedule identifier |
| **Queue** | Clickable link to `/queues/:name` |
| **Job name** | Worker routing name (`default` if unset) |
| **Schedule** | Cron expression (for example `0 9 * * *`) or `every <N>ms` |
| **Timezone** | Configured IANA timezone (or a dash for server default) |
| **Priority** | Scheduled job priority (or a dash) |
| **Next Run** | Local date and time of the next scheduled firing |
| **Runs** | Execution count, shown as `executions / maxLimit` when capped |
| **Delete** | Trash icon to remove the schedule after confirmation |

## What you can do

### Create a schedule upsert

1. Enter a unique **Name** and choose a **Queue** (populated via a `<datalist>` from active queues, or type any new queue name).
2. Set the **Spawned job name** workers route on (defaults to `default`, separate from job payload).
3. Choose **cron** or **every**:
   - In **cron** mode, enter a cron expression or click a **preset chip** (`Every 5m`, `Hourly`, `Daily 09:00`, `Midnight`). A live preview shows the next three browser-local fire times and notes the server timezone.
   - In **every** mode, enter a positive interval in **milliseconds** (for example `300000` for 5 minutes).
4. Provide valid JSON in **Data (JSON)** (leave `{}` if none is needed).
5. Expand **Advanced options** as needed:
   - Configure **Timezone (IANA)**, **Priority**, **Max executions (`maxLimit`)**, **Unique key**, and explicit toggles (`prevent overlap`, `skip if no worker`, `run immediately`, `skip missed on restart`).
   - Configure **Cron deduplication** (`Dedup TTL (ms)`, `extend TTL`, `replace duplicate`).
   - Configure **Spawned-job options**, including `Max attempts`, **structured backoff** (`Backoff (ms)`, `Backoff strategy`: `flat`, `fixed`, or `exponential`, and `Backoff max delay (ms)` sent as `{ type, delay, maxDelay? }`), `Timeout (ms)`, `Delay (ms)`, `Stall timeout (ms)`, `remove on complete`, and `remove on fail`.
6. Click **Submit upsert** and confirm the last-writer-wins prompt.

### Delete a schedule

Click the trash icon on any row and confirm to call `DELETE /crons/:name`. Deletion is permanent; errors appear in an alert banner above the form.

## Controls, options & behavior

- Polls `GET /crons` on the global refresh interval (default `3000 ms`, pausing when hidden or on HTTP 401), polls `GET /queues/summary` every `30 s` for the **Queue** `<datalist>`, and mutates via `POST /crons` (after an immediate `GET /crons` preflight) and `DELETE /crons/:name`.
- Cron validation matches Bunqueue and Bun's native cron parser: standard **5-field** syntax (including Bun's optional leading `+` on numeric values), **6-field** syntax with leading seconds, and official `@yearly`, `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, and `@hourly` presets. Seven-field years and Croner-only `L`, `W`, `#`, and `?` extensions are rejected before submission.
- Every overlap, worker, and restart toggle initializes to Bunqueue defaults and is transmitted explicitly so turning a switch off cannot silently fall back to an `on` server default.

## Safety & limits

::: warning `POST /crons` is a last-writer-wins upsert
Bunqueue has no create-only or version precondition on `POST /crons`. The form refuses already-observed names and re-fetches `GET /crons` immediately before posting, failing closed if the name appears. A simultaneous write from another client between that preflight and `POST` can still race. Use globally unique schedule names and confirm only when last-writer-wins is acceptable.
:::

- Schedules cannot be edited or paused in place. Delete the schedule, wait for the table to refresh, and submit a replacement upsert.
- Legacy Croner-only persisted schedules (`L`, `W`, `#`, `?`, or 7 fields) created on older Bunqueue releases can make newer brokers fail closed on startup. Remove or rewrite them before upgrading.
- Interval schedules use milliseconds (`30000` is 30 seconds, not 30 minutes).

## Related pages

- [Queues](/guide/queues): inspect the destination queue receiving scheduled jobs.
- [Add Job](/guide/add-job): enqueue one-off jobs with matching retry and backoff options.
- [Jobs Explorer](/guide/jobs): track jobs spawned by your cron schedules.
- [Known Issues](/known-issues): documented upstream upsert behavior and classic-route notes.
