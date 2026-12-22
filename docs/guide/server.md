---
title: Server Control
description: Start, stop, or restart the Bunqueue server, reload TLS certificates, edit its launch configuration, and read live process logs.
---

# Server Control

Run the Bunqueue server process from the dashboard: start, stop, or restart it, reload TLS certificates without downtime, edit launch settings, check SQLite disk usage, and read live process logs.

**Route:** `/server` · **Needs:** Control agent, Bunqueue HTTP API

![Server screen with status, configuration, storage, and process logs](../screenshots/server.png)

## What you can do

| Task | How |
| --- | --- |
| Start, stop, or restart | Click **Start**, **Stop**, or **Restart**. **Stop** and **Restart** ask for confirmation and report the TCP and WebSocket connections that will drop. |
| Reload TLS certificates | Click **Reload TLS**, shown while the server runs with `TLS_CERT_FILE` and `TLS_KEY_FILE` set. It sends `SIGHUP`, so certificates reload in place and clients stay connected. |
| Change launch settings | Edit the command, ports, data path, or environment variables, then click **Save config**. |
| Apply settings now | Click **Save & restart** (shown while the server runs) and confirm. |
| Add a common variable | Click a preset chip in the environment editor. |
| Read the logs | Filter **Process logs** by stream or text. Use **Follow**, **Times**, **Copy**, and **Download** (`.log`). |

Saved settings never change the running process. They apply on the next start, and a **Restart to apply changes** hint stays visible until then.

## What you see

### Status console

The status dot and top bar show the process state. Green: running and healthy. Amber: starting, stopping, or waiting for health. Red: stopped or crashed.

| Vital | Meaning |
| --- | --- |
| State and version | `Running`, `Starting`, `Stopping`, `Stopped`, or `External`, the Bunqueue version, and a non-zero exit code after a crash. |
| Health and uptime | `healthy` or `waiting for health…`, the PID, and an uptime clock that ticks every second while the tab is visible. |
| **Memory** | RSS in MB from `GET /health`, with heap used and total on hover. A dash while stopped. |
| **Connections** | `tcp`, `ws`, and `sse` client counts from `GET /health`. A dash while stopped. |
| **API endpoint** | Link to the server's health URL (`https` when TLS is configured), with a copy button. |
| **Ports** | HTTP and TCP ports, `6790` and `6789` by default. |
| **Started**, **Control agent**, **Storage** | Start time, agent address, and storage driver (`sqlite` or `postgres · <namespace>`). |

### Panels

| Panel | Content |
| --- | --- |
| **Configuration** | Launch command, HTTP port, TCP port, SQLite data path, and extra environment variables. |
| **Storage** | A proportional bar for the SQLite file and its `-wal` and `-shm` sidecars, total size on disk, copyable path, and last write time. |
| **Process logs** | A rolling tail of the last ~800 lines, colored by stream (`stdout`, `stderr`, `sys`). |

The default command, `builtin`, runs the Bunqueue that ships with the dashboard: nothing to download, and no Bun needed with the native program. It accepts connections from this computer only. To accept workers from other machines, add `HOST=0.0.0.0` to the extra environment variables and protect the server with `AUTH_TOKENS`. Any other command runs exactly as written.

Preset chips cover `AUTH_TOKENS`, `LOG_LEVEL`, `LOG_FORMAT`, `TRUST_PROXY`, `TRUST_PROXY_HOPS`, `TLS_CERT_FILE`, `TLS_KEY_FILE`, `METRICS_AUTH`, `METRICS_MAX_QUEUES`, `CORS_ALLOW_ORIGIN`, `TCP_MAX_CONNECTIONS`, `TCP_AUTH_TIMEOUT_MS`, the PostgreSQL keys, retention settings, timeouts, `WEBHOOK_MAX_RETRIES`, `S3_BACKUP_ENABLED`, and `S3_BUCKET`.

### Attach-only mode (`BUNQUEUE_MANAGED=0`)

Set `BUNQUEUE_MANAGED=0` when systemd, Docker, Kubernetes, or another supervisor owns Bunqueue.

- The status console reads **External**. It reports the agent's authenticated probe of `BUNQUEUE_URL/health`, which separates a reachable but degraded broker from an unreachable one.
- **Start**, **Stop**, **Restart**, **Reload TLS**, launch configuration, local storage stats, and child logs are hidden.
- Direct lifecycle or config requests return HTTP `409`.
- S3 backup restore is blocked, because the agent cannot verify that an external broker is stopped.

### Storage and retention

- **PostgreSQL.** Set `BUNQUEUE_STORAGE_DRIVER=postgres`, `BUNQUEUE_POSTGRES_URL`, and the same `BUNQUEUE_POSTGRES_NAMESPACE` on every broker. Upgrade every broker in a shared namespace together across schema migrations.
- **Workflow Engine with PostgreSQL.** Keep **Data path** on a durable folder. The agent strips SQLite path aliases from the broker environment and keeps Workflow state local.
- **Completed jobs.** `BUNQUEUE_MAX_COMPLETED_JOBS` caps the hot in-memory and recovery snapshot without deleting durable rows. Set `BUNQUEUE_COMPLETED_RETENTION_MS` only when durable completed jobs should expire by age.
- **Saved settings.** They persist in `~/.bunqueue-dashboard/config.json`, or in the file named by `AGENT_CONFIG_PATH`. On agent restart they override the initial environment defaults and do not start Bunqueue.

## API calls

| Action | Request |
| --- | --- |
| Status, logs | `GET /control/status` and `GET /control/logs` on the agent, on the global refresh interval |
| Memory, connections | `GET /health` on Bunqueue with `strict: false`, only while the server runs or is reachable |
| Start, stop, restart | `POST /control/start`, `POST /control/stop`, `POST /control/restart` |
| Reload TLS | `POST /control/reload-tls` |
| Save config | `PUT /control/config` |

The agent listens on `:6800` by default. The refresh interval comes from [Settings](/guide/settings): `3000 ms` by default, `500 ms` at least. Polling stops in hidden tabs and after an HTTP `401`, with at most one request in flight.

## Limits

::: warning Copy the SQLite database before you upgrade Bunqueue
Bunqueue applies schema migrations before it binds ports and resumes checkpointed migrations across restarts. Do not downgrade a migrated file.
:::

- **Ports.** HTTP and TCP ports must be whole numbers from `1` to `65535` and must differ. Invalid values block saving.
- **Reload TLS.** It needs both `TLS_CERT_FILE` and `TLS_KEY_FILE` (saved `extraEnv` is checked before `process.env`) and a running server. It works on POSIX only: the agent rejects it on Windows and on a stopped or exited child (`ESRCH`).
- **Offline agent.** If the agent stops answering after the first load, an amber banner marks the state as stale. **Start**, **Stop**, **Restart**, and **Reload TLS** stay disabled until it answers, and the screen reconnects without a reload.
- **Parent folder.** Bunqueue creates the SQLite file, not its parent directory. If startup still fails with "cannot open", create the folder first.
- **SQLite-only tools.** [Database](/guide/database) and [S3 Backup](/guide/s3) are unavailable while PostgreSQL storage is active.

## Related

- [Control Agent](/agent): agent architecture, `AGENT_TOKEN` authentication, and environment variables.
- [Fleet](/guide/fleet): operate several PostgreSQL-backed brokers together.
- [Diagnostics](/guide/diagnostics): health checks, orchestrator probes, GC, and CLI diagnostics.
- [S3 Backup](/guide/s3): snapshots and stopped-server restore through the agent.
