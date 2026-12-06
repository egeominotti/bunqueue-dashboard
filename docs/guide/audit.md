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
| **Client** | Browser address as seen by the server (with `TRUST_PROXY=1`, the last `X-Forwarded-For` entry, the one your proxy appended), or `loopback` for direct agent calls |
| **Broker** | For a server-managed broker, its `DASHBOARD_BROKERS` id; the request line reads `/brokers/<id>/...` |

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

## Server-managed brokers

A fleet profile that points the browser straight at another broker never passes through this server, so neither read-only mode nor the audit log can see it. List those brokers on the server instead:

<CopyCommand command="DASHBOARD_BROKERS=eu=http://bq-eu:6790,us=https://bq-us.example.com bunx bunqueue-dashboard" label="Copy managed brokers start command" />

- Each broker is proxied at `/brokers/<id>/*` with the same origin check, `BUNQUEUE_TOKEN` gate, lockout, read-only rule and audit log as `/api/*`. Audit entries name the broker.
- The browser learns the ids from `GET /-/config` and shows them in **Settings › Bunqueue fleet connections** as `(server)` nodes. Their URLs cannot be edited or removed, and the broker addresses never reach the browser.
- Ids use lowercase letters, digits and dashes (up to 32 characters, up to 32 brokers). URLs are `http(s)://host[:port]` without credentials, query or fragment. Invalid entries stop startup.
- The server forwards the browser's `Authorization` header to the broker. With `BUNQUEUE_TOKEN` set, remote clients must send that token, so every managed broker must accept it (or run without auth on a private network).

### Restricted connections

With `DASHBOARD_BROKERS` or `DASHBOARD_READ_ONLY` set, the page's Content-Security-Policy adds `connect-src 'self'`: the browser can only reach Bunqueue through this server. The fleet editor explains the mode, rejects node URLs on another origin and disables **Add node**. Set `DASHBOARD_ALLOW_DIRECT_BROKERS=1` to allow direct profiles again, or `0` to restrict a dashboard that has neither setting.

## Failed-token lockout

An address that sends a wrong or missing `BUNQUEUE_TOKEN`, `AGENT_TOKEN` or metrics token `10` times within a minute gets `429 Too Many Requests` with `Retry-After` for the next `300` seconds, even with the right token. A correct token clears the count. The lockout covers `/api/*`, `/brokers/*`, `/agent/*` and `/-/metrics`.

| Setting | Behavior |
| --- | --- |
| `DASHBOARD_AUTH_MAX_FAILURES` | Wrong tokens allowed per address per minute, `0` to `1000`. `0` turns the lockout off. |
| `DASHBOARD_AUTH_LOCKOUT_SECONDS` | Lockout length, `10` to `86400`. |

Behind a proxy, set `TRUST_PROXY=1` so the lockout sees client addresses instead of the proxy's. The Docker image has no lockout: rate-limit at your ingress or load balancer.

## Docker image

The Caddy image applies the same read-only rule to its `/api/*` proxy:

<CopyCommand command="docker run --rm -p 127.0.0.1:8080:80 -e BUNQUEUE_URL=http://host.docker.internal:6790 -e DASHBOARD_READ_ONLY=1 ghcr.io/egeominotti/bunqueue-dashboard:latest" label="Copy read-only Docker command" />

The image has no control agent, so its audit trail is the container log: Caddy writes each non-read request as one JSON line on stdout (with `Authorization` and `Cookie` redacted). The `/audit` page needs the binary, `bunx` or the all-in-one server. The image also accepts `DASHBOARD_BROKERS` (with `BUNQUEUE_URL`) and applies restricted connections the same way.

## Limits

- With `DASHBOARD_ALLOW_DIRECT_BROKERS=1`, fleet profiles that point the browser straight at another broker bypass the server. In read-only mode the browser still refuses those changes, but only the browser does. Use `DASHBOARD_BROKERS` instead.
- `bun start` (development) governs `/agent/*` only: Vite proxies `/api/*` straight to Bunqueue.
- The client address is the one the dashboard server sees. Behind a proxy, set `TRUST_PROXY=1`; the server then trusts only the last `X-Forwarded-For` entry, so with two proxies in a row (CDN, then ingress) every client shares the address of the first one.
