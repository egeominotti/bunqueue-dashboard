---
title: Cron Jobs
description: Create and delete repeatable job schedules with cron expressions or fixed intervals, plus timezone, retry, and deduplication options.
---

# Cron Jobs

Create and delete repeatable job schedules. Bunqueue runs them with Bun's native cron parser, and the form validates the same syntax before it submits.

**Route:** `/cron` (alias `/cron-manager`) · **Needs:** Bunqueue HTTP API

![Cron Jobs screen with the schedule form and saved schedules](../screenshots/cron.png)

## What you can do

| Task | How |
| --- | --- |
| Create a schedule | Fill the **Create schedule via upstream upsert** form and click **Submit upsert**. |
| Delete a schedule | Click the trash icon on its row and confirm. Deletion is permanent. |
| Change a schedule | Delete it, wait for the table to refresh, then submit a replacement. |
| Open the target queue | Click the name in the **Queue** column to open `/queues/:name`. |

### Create a schedule

1. Enter a unique **Name** (max 256 characters) and a **Queue**. The queue field suggests existing queues and accepts a new name.
2. Set **Spawned job name**, the name workers route on. It defaults to `default` and is separate from the payload.
3. Choose **cron** and enter an expression or click a preset: **Every 5m**, **Hourly**, **Daily 09:00**, **Midnight**. Or choose **every** and enter a positive interval in milliseconds, such as `300000` for 5 minutes.
4. Enter the payload in **Data (JSON)**. Leave `{}` when the job needs none.
5. Open **+ Advanced options** if you need any of them.
6. Click **Submit upsert** and confirm the last-writer-wins prompt.

In **cron** mode a preview shows the next three run times in browser-local time and notes the server timezone.

| Advanced group | Fields |
| --- | --- |
| Schedule | **Timezone (IANA)**, **Priority**, **Max executions** (`maxLimit`), **Unique key** |
| Toggles | `prevent overlap`, `skip if no worker`, `run immediately`, `skip missed on restart` |
| **Cron deduplication** | `Dedup TTL (ms)`, `extend TTL`, `replace duplicate`, `keep last if active` |
| **Spawned-job options** | `Max attempts`, `Backoff (ms)`, `Backoff strategy`, `Backoff max delay (ms)`, `Backoff jitter (0-1)`, `Timeout (ms)`, `Delay (ms)`, `Stall timeout (ms)`, `remove on complete`, `remove on fail` |

The four toggles start at Bunqueue's defaults and are always sent explicitly, so switching one off cannot fall back to an `on` server default. `Backoff strategy` is `flat`, `fixed`, or `exponential`, and backoff is sent as `{ type, delay, maxDelay?, jitter? }`.

## What you see

The form sits above a table of every registered schedule, 15 rows per page. The page header reads **Cron Manager**.

| Column | Content |
| --- | --- |
| **Name** | Unique schedule name |
| **Queue** | Link to `/queues/:name` |
| **Job name** | Name workers route on, `default` if unset |
| **Schedule** | Cron expression, for example `0 9 * * *`, or `every <N>ms`. A schedule created with the Bunqueue `JobScheduler` SDK also shows its window (`from` / `until`) and `key`. |
| **Timezone** | Configured IANA timezone, or a dash for the server default |
| **Priority** | Priority of the spawned jobs, or a dash |
| **Next Run** | Local date and time of the next run. **Ended** once the schedule is past its `endDate`. |
| **Runs** | Execution count, shown as `executions / maxLimit` when capped |

The last column holds the trash icon. A failed delete shows in an alert banner above the form.

### Cron syntax

| Syntax | Result |
| --- | --- |
| 5 fields, including Bun's optional leading `+` on numeric values | Accepted |
| 6 fields with leading seconds | Accepted |
| `@yearly`, `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly` | Accepted |
| 7 fields (years) | Rejected before submit |
| Croner-only `L`, `W`, `#`, and `?` | Rejected before submit |

## API calls

| Action | Request |
| --- | --- |
| List schedules | `GET /crons`, on the global refresh interval (`3000 ms` by default) |
| Queue suggestions | `GET /queues/summary`, every 30 s |
| Create | `GET /crons` as a preflight, then `POST /crons` |
| Delete | `DELETE /crons/:name` |

Polling stops while the tab is hidden and after an HTTP `401`.

## Limits

::: warning `POST /crons` overwrites by name
Bunqueue has no create-only or version precondition on `POST /crons`, so the last writer wins. The form refuses names it has already seen and re-fetches `GET /crons` right before posting, failing closed if the name appears. A write from another client between that preflight and the `POST` can still race. Use globally unique schedule names, and confirm only when last-writer-wins is acceptable.
:::

- **No edit or pause in place.** The form refuses a name that already exists, so you delete the schedule, wait for the table to refresh, and submit a replacement.
- **Legacy Croner syntax can block startup.** Persisted schedules that use `L`, `W`, `#`, `?`, or 7 fields, created on older Bunqueue releases, can make newer brokers fail closed on startup. Remove or rewrite them before you upgrade.
- **Intervals are milliseconds.** `30000` is 30 seconds, not 30 minutes.
- **No start or end date in the form.** `POST /crons` does not forward `startDate`, `endDate`, or `schedulerKey`. Set a window with the Bunqueue `JobScheduler` SDK; the table then shows it.

## Related

- [Queues](/guide/queues): the destination queue that receives the scheduled jobs.
- [Add Job](/guide/add-job): one-off jobs with the same retry and backoff options.
- [Jobs Explorer](/guide/jobs): the jobs your schedules spawned.
- [Known Issues](/known-issues): the upstream upsert behavior and classic-route notes.
