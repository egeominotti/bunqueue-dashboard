---
title: Audit Log and Read-only Mode
description: Record every change made through the dashboard with who, what, target and result, export it as CSV, and run a server-enforced read-only viewer deployment.
---

# Audit Log and Read-only Mode

Two server-side controls for teams that share one dashboard: an **audit trail** of every change made through it, and a **read-only mode** that refuses every change on the server, whatever the browser sends.

**Route:** `/audit` (sidebar **Management › Audit log**, or search "audit" in `Cmd+K`).

## What gets recorded

The dashboard server records one entry for each state-changing request it handles, on both surfaces:

| Surface | Recorded | Not recorded |
| --- | --- | --- |
| `/api/*` (proxied to Bunqueue) | `POST`, `PUT`, `PATCH`, `DELETE` | `GET`, `HEAD`, `OPTIONS`, and the read-only `POST /jobs/:id/wait` |
| `/agent/*` (control agent) | Server lifecycle, config, backups, Flow and Workflow controls, Queue operations | Reads, plus the read-only `POST /db/query` and `POST /flows/results` |

Each entry holds:

| Field | Content |
| --- | --- |
| **Time** | When the request arrived (shown in the clock chosen in [Settings](/guide/settings)) |
| **Action** | A readable name such as `Pause queue`, `Cancel job` or `Update server configuration`, plus the raw request line |
| **Target** | Queue, job, cron, webhook or workflow the request named |
| **Result** | `OK`, `FAILED` or `BLOCKED` with the HTTP status |
| **Duration** | Time until the upstream answered |
| **Client** | Browser address as seen by the server (`X-Forwarded-For` first hop only with `TRUST_PROXY=1`), or `loopback` for direct agent calls |

Request bodies, query strings and tokens are never stored.

## Retention

| Setting | Behavior |
| --- | --- |
| Default | The newest `1000` entries stay in memory and reset on restart. |
| `DASHBOARD_AUDIT_CAPACITY` | Size of the in-memory window, `10` to `100000`. |
| `DASHBOARD_AUDIT_LOG=/var/log/bunqueue-dashboard/audit.jsonl` | Also appends every entry as one JSON line to this file (created with mode `0600`, folder `0700`). Ship it to your log pipeline for long-term retention. |

The page polls `GET /agent/audit` and shows the in-memory window. **Export CSV** downloads the filtered rows with ISO-8601 UTC timestamps.

## Read-only mode

Start the server with `DASHBOARD_READ_ONLY=1` to run a viewer deployment:

<CopyCommand command="DASHBOARD_READ_ONLY=1 bunx bunqueue-dashboard" label="Copy read-only start command" />

- Every state-changing `/api/*` and `/agent/*` request gets `403` with `{ "ok": false, "readOnly": true }` before it reaches Bunqueue or the agent, and is recorded as `BLOCKED`.
- Reads keep working: queues, jobs, metrics, logs, SQLite inspection and the audit log itself.
- The browser shows a **Read-only** banner and topbar chip, and action buttons explain the mode instead of opening a confirmation that cannot succeed.
- The value is strict: `1`/`true`/`yes`/`on` or `0`/`false`/`no`/`off`. Anything else stops the server at startup, so a typo never leaves a viewer deployment writable.

Run a second, writable instance behind a narrower access policy for the operators who make changes.

## Docker image

The Caddy image applies the same read-only rule to its `/api/*` proxy:

<CopyCommand command="docker run --rm -p 127.0.0.1:8080:80 -e BUNQUEUE_URL=http://host.docker.internal:6790 -e DASHBOARD_READ_ONLY=1 ghcr.io/egeominotti/bunqueue-dashboard:latest" label="Copy read-only Docker command" />

The image has no control agent, so its audit trail is the container log: Caddy writes each non-read request as one JSON line on stdout (with `Authorization` and `Cookie` redacted). The `/audit` page needs the binary, `bunx` or the all-in-one server.

## Limits

- Fleet profiles that point the browser straight at another broker (not through this server's `/api`) bypass the server. In read-only mode the browser still refuses those changes, but only the browser does.
- `bun start` (development) governs `/agent/*` only: Vite proxies `/api/*` straight to Bunqueue.
- The client address is the one the dashboard server sees. Behind a proxy, set `TRUST_PROXY=1` and have the proxy overwrite `X-Forwarded-For`.
