---
title: Server Control
description: Start, stop, restart, reload TLS certificates, edit launch configuration, and tail live logs for your Bunqueue server.
---

# Server Control

Manage the Bunqueue server process from one screen: start, stop, or restart the broker, reload TLS certificates without downtime, edit launch settings, check SQLite disk usage, and read live process logs.

**Route:** `/server`

![Server Control](../screenshots/server.png)

## What you see

The page contains four panels: a **Status console**, a **Configuration** card, a **Storage** panel, and a live **Process logs** tail.

### Status console

A colored status dot and top power bar show current process state: green when running and healthy, amber while starting, stopping, or waiting for health, and red when stopped or crashed.

| Vital | Meaning |
| --- | --- |
| **State & version** | `Running`, `Starting`, `Stopping`, `Stopped` (or `External` when `BUNQUEUE_MANAGED=0`), reported Bunqueue version, and non-zero exit code if the child crashed. |
| **Health & uptime** | Health check result (`healthy` or `waiting for health…`), PID, and a client-side 1-second uptime clock (paused when the tab is hidden). |
| **Memory** | Live RSS in MB from `GET /health` (hover for heap used and total). Shows a dash while stopped. |
| **Connections** | Live `tcp`, `ws`, and `sse` client counts from `GET /health`. Shows a dash while stopped. |
| **API endpoint** | Clickable server health link (`http` or `https` when TLS is configured) with a copy button. |
| **Ports** | Active HTTP and TCP ports (`6790` and `6789` by default). |
| **Started & Storage** | Start timestamp, control agent address, and active storage driver (`sqlite` or `postgres · <namespace>`). |

### Configuration, Storage, and Process logs

- **Configuration:** launch command (default `bunx bunqueue start` using the pinned Bunqueue version in `package.json`), HTTP port, TCP port, SQLite data path, and extra environment variables. The agent creates the data path's parent folder (for example `./data`) before each SQLite start, so a fresh install starts on the first click.
- **Storage:** proportional bar showing the SQLite database file plus its `-wal` and `-shm` sidecars, total size on disk, copyable path, and last write time.
- **Process logs:** rolling tail of the last ~800 lines, color-coded by stream (`stdout`, `stderr`, `sys`), with stream filter, text search, **Follow** auto-scroll toggle, **Times** toggle, **Copy**, and **Download** (`.log`).

## What you can do

- Start, stop, or restart the managed process. Stop and Restart prompt for confirmation and report active TCP and WebSocket connections that will be disconnected.
- Click **Reload TLS** while running with both `TLS_CERT_FILE` and `TLS_KEY_FILE` set to send `SIGHUP` via `POST /control/reload-tls` and reload certificates in place without dropping clients.
- Edit command, ports, data path, or environment variables, then click **Save config** (applied on next start) or **Save & restart** (shown while running).
- Click preset chips in the environment editor to insert common Bunqueue keys (`AUTH_TOKENS`, `LOG_LEVEL`, `LOG_FORMAT`, `TLS_CERT_FILE`, `TLS_KEY_FILE`, `METRICS_AUTH`, `METRICS_MAX_QUEUES`, `CORS_ALLOW_ORIGIN`, PostgreSQL keys, retention settings, timeouts, `WEBHOOK_MAX_RETRIES`, `S3_BACKUP_ENABLED`, `S3_BUCKET`).

::: tip Configuration changes apply on the next start
Editing command, ports, data path, or environment variables never modifies the running process in place. Click **Save & restart** to apply changes right away; otherwise a "Restart to apply changes" hint stays visible until the next restart.
:::

## Controls, options & behavior

### Attach-only mode (`BUNQUEUE_MANAGED=0`)

Set `BUNQUEUE_MANAGED=0` when systemd, Docker, Kubernetes, or another supervisor owns Bunqueue:

- The Status console switches to **External** and reports the agent's authenticated `BUNQUEUE_URL/health` probe, separating a reachable degraded broker from an unreachable one.
- **Start**, **Stop**, **Restart**, **Reload TLS**, launch configuration, local storage stats, and child logs are hidden.
- Direct lifecycle or config requests return HTTP `409`, and S3 backup restore is blocked because the agent cannot verify that an external broker is stopped.

### Storage modes, migrations, and retention

| Topic | Behavior |
| --- | --- |
| **PostgreSQL multi-broker** | Set `BUNQUEUE_STORAGE_DRIVER=postgres`, `BUNQUEUE_POSTGRES_URL`, and the same `BUNQUEUE_POSTGRES_NAMESPACE` on every broker. Upgrade every broker in a shared namespace together across schema migrations. Keep **Data path** on a durable folder if you use the Workflow Engine; the agent strips SQLite path aliases from the broker env while keeping Workflow state local. |
| **SQLite migrations** | Copy your SQLite database before upgrading. Bunqueue applies schema migrations before binding ports and resumes checkpointed migrations across restarts. Do not downgrade a migrated file. |
| **Completed-job retention** | `BUNQUEUE_MAX_COMPLETED_JOBS` caps the hot in-memory/recovery snapshot without deleting durable rows. Set `BUNQUEUE_COMPLETED_RETENTION_MS` only when durable completed jobs should expire by age. |
| **Config persistence** | Saved launch settings persist in `.bunqueue-dashboard/config.json` (or an absolute `AGENT_CONFIG_PATH`) and override initial env defaults on agent restart without starting Bunqueue automatically. |

::: details Endpoints and polling
- Control agent (`:6800` default): `GET /control/status`, `POST /control/start`, `POST /control/stop`, `POST /control/restart`, `POST /control/reload-tls`, `PUT /control/config`, and `GET /control/logs`.
- Live vitals: `GET /health` (called with `strict: false`) while the process is running or reachable.
- Polling uses the global interval from [Settings](/guide/settings) (default 3,000 ms, floor 500 ms), pauses in hidden tabs and on HTTP 401, and allows at most one request in flight.
:::

## Safety & limits

- **Port validation:** HTTP and TCP ports must be whole numbers from `1` to `65535` and must differ. Invalid values block saving.
- **Reload TLS guards:** `POST /control/reload-tls` works on POSIX only (rejected on Windows), fails on stopped or exited children (`ESRCH`), and requires both `TLS_CERT_FILE` and `TLS_KEY_FILE` (checking saved `extraEnv` before `process.env`).
- **Offline agent:** if the control agent stops answering after initial load, an amber banner warns that the state is stale and disables Start, Stop, Restart, and Reload TLS until the agent responds again. Reconnection happens automatically with no page reload.
- **Parent folder required:** Bunqueue creates the SQLite file itself, not its parent directory. Create the folder first if startup fails with "cannot open".
- **SQLite-only tools:** [Database](/guide/database) and [S3 Backup](/guide/s3) are unavailable while PostgreSQL storage is active.

## Related pages

- [Control Agent](/agent): agent architecture, `AGENT_TOKEN` authentication, and environment variables
- [Fleet](/guide/fleet): operate multiple PostgreSQL-backed brokers together
- [Diagnostics](/guide/diagnostics): health checks, orchestrator probes, GC, and CLI diagnostics
- [S3 Backup](/guide/s3): snapshots and stopped-server restore through the local agent
