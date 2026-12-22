---
title: Audit Log and Read-only Mode
description: Review every change made through the dashboard, export it as CSV, and run a server-enforced read-only viewer deployment.
---

# Audit Log and Read-only Mode

Two server-side controls for teams that share one dashboard. The audit trail records every change made through the dashboard. Read-only mode refuses every change on the server, whatever the browser sends.

**Route:** `/audit` · **Needs:** Control agent · **Keys:** `⌘K` or `Ctrl+K`, then type "audit"

![Audit log screen listing recent changes with their target, result, duration, and client](../screenshots/audit.png)

## What you can do

| Task | How |
| --- | --- |
| Open the log | Open **Logs** in the sidebar, then click **Audit log**. |
| Find a change | Type in the filter box. It matches action, target, client, request line, and status. |
| Show one result type | Pick **Succeeded**, **Failed**, or **Blocked (read-only)**. |
| Export | Click **Export CSV**. It downloads every retained entry that matches the filters, with ISO-8601 UTC timestamps. |
| Keep a durable record | Set `DASHBOARD_AUDIT_LOG` ([Retention](#retention)). |
| Run a viewer deployment | Set `DASHBOARD_READ_ONLY=1` ([Read-only mode](#read-only-mode)). |
| Cover other brokers | Set `DASHBOARD_BROKERS` ([Server-managed brokers](#server-managed-brokers)). |

## What you see

A summary strip shows **Mode** (`Read-write` or `Read-only`), **Retention**, **Changes**, **Failed**, and **Blocked**. Each entry holds:

| Field | Content |
| --- | --- |
| **Time** | When the request arrived, in the clock chosen in [Settings](/guide/settings). |
| **Action** | A readable name such as `Pause queue`, `Cancel job`, or `Update server configuration`, plus the raw request line. |
| **Target** | The queue, job, cron, webhook, or workflow the request named. |
| **Result** | `OK`, `FAILED`, or `BLOCKED`, with the HTTP status. |
| **Duration** | Time until the upstream answered. |
| **Client** | Browser address as the server sees it, or `loopback` for direct agent calls. With `TRUST_PROXY=1`, the last `X-Forwarded-For` entry, the one your proxy appended. |
| **Broker** | For a server-managed broker, its `DASHBOARD_BROKERS` id. The request line reads `/brokers/<id>/...`. |

Request bodies, query strings, and tokens are never stored.

### What gets recorded

The dashboard server records one entry for each state-changing request it handles.

| Surface | Recorded | Not recorded |
| --- | --- | --- |
| `/api/*` (proxied to Bunqueue) | `POST`, `PUT`, `PATCH`, `DELETE` | `GET`, `HEAD`, `OPTIONS`, and the read-only `POST /jobs/:id/wait` |
| `/agent/*` (control agent) | Server lifecycle, config, backups, Flow and Workflow controls, Queue operations | Reads, plus the read-only `POST /db/query` and `POST /flows/results` |

## API calls

The page polls `GET /agent/audit?limit=50&offset=&outcome=&q=` on the global refresh interval. The agent filters and pages, so every retained entry is reachable, `50` per page. **Export CSV** fetches every entry that matches the filters, `1000` per request.

## Retention

| Setting | Behavior |
| --- | --- |
| Default | The newest `1000` entries stay in memory and reset on restart. |
| `DASHBOARD_AUDIT_CAPACITY` | Size of the in-memory window, `10` to `100000`. |
| `DASHBOARD_AUDIT_LOG` | A file path, such as `/var/log/bunqueue-dashboard/audit.jsonl`. Every entry is also appended to it as one JSON line. |

The audit file is created with mode `0600` and its folder with `0700`. Ship it to your log pipeline for long-term retention.

## Read-only mode

Start the server with `DASHBOARD_READ_ONLY=1` to run a viewer deployment:

<CopyCommand command="DASHBOARD_READ_ONLY=1 bunx bunqueue-dashboard" label="Copy read-only start command" />

- Every state-changing `/api/*` and `/agent/*` request gets `403` with `{ "ok": false, "readOnly": true }` before it reaches Bunqueue or the agent. It is recorded as `BLOCKED`.
- Reads keep working: queues, jobs, metrics, logs, SQLite inspection, and the audit log itself.
- The browser shows a **Read-only** banner and top bar chip. Action buttons explain the mode instead of opening a confirmation that cannot succeed.
- The value is strict: `1`, `true`, `yes`, `on`, or `0`, `false`, `no`, `off`. Anything else stops the server at startup, so a typo never leaves a viewer deployment writable.

Run a second, writable instance behind a narrower access policy for the operators who make changes.

## Server-managed brokers

A fleet profile that points the browser straight at another broker never passes through this server, so neither read-only mode nor the audit log can see it. List those brokers on the server instead:

<CopyCommand command="DASHBOARD_BROKERS=eu=http://bq-eu:6790,us=https://bq-us.example.com bunx bunqueue-dashboard" label="Copy managed brokers start command" />

- **Proxy.** Each broker is served at `/brokers/<id>/*` with the same origin check, `BUNQUEUE_TOKEN` gate, lockout, read-only rule, and audit log as `/api/*`. Audit entries name the broker.
- **Browser.** It learns the ids from `GET /-/config` and shows them in **Settings › Bunqueue fleet connections** as `(server)` nodes. Their URLs cannot be edited or removed, and the broker addresses never reach the browser.
- **Format.** Ids use lowercase letters, digits, and dashes: up to 32 characters, up to 32 brokers. URLs are `http(s)://host[:port]` without credentials, query, or fragment. An invalid entry stops startup.
- **Tokens.** The server forwards the browser's `Authorization` header to the broker. With `BUNQUEUE_TOKEN` set, remote clients must send that token, so every managed broker must accept it or run without auth on a private network.

### Restricted connections

With `DASHBOARD_BROKERS` or `DASHBOARD_READ_ONLY` set, the page's Content-Security-Policy adds `connect-src 'self'`: the browser can reach Bunqueue only through this server. The fleet editor explains the mode, rejects node URLs on another origin, and disables **Add node**.

Set `DASHBOARD_ALLOW_DIRECT_BROKERS=1` to allow direct profiles again, or `0` to restrict a dashboard that has neither setting.

## Failed-token lockout

An address that sends a wrong or missing `BUNQUEUE_TOKEN`, `AGENT_TOKEN`, or metrics token `10` times within a minute is locked out. For the next `300` seconds it gets `429 Too Many Requests` with `Retry-After`, even with the right token. A correct token clears the count. The lockout covers `/api/*`, `/brokers/*`, `/agent/*`, and `/-/metrics`.

| Setting | Behavior |
| --- | --- |
| `DASHBOARD_AUTH_MAX_FAILURES` | Wrong tokens allowed per address per minute, `0` to `1000`. `0` turns the lockout off. |
| `DASHBOARD_AUTH_LOCKOUT_SECONDS` | Lockout length, `10` to `86400`. |

Behind a proxy, set `TRUST_PROXY=1` so the lockout sees client addresses instead of the proxy's.

## Docker image

The Caddy image applies the same read-only rule to its `/api/*` proxy:

<CopyCommand command="docker run --rm -p 127.0.0.1:8080:80 -e BUNQUEUE_URL=http://host.docker.internal:6790 -e DASHBOARD_READ_ONLY=1 ghcr.io/egeominotti/bunqueue-dashboard:latest" label="Copy read-only Docker command" />

- **Audit trail.** The image has no control agent, so its audit trail is the container log. Caddy writes each non-read request as one JSON line on stdout, with `Authorization` and `Cookie` redacted.
- **No `/audit` page.** The page needs the binary, `bunx`, or the all-in-one server.
- **Managed brokers.** The image accepts `DASHBOARD_BROKERS` (with `BUNQUEUE_URL`) and applies restricted connections the same way.
- **No lockout.** Rate-limit at your ingress or load balancer.

## Limits

::: warning Direct profiles bypass the server
With `DASHBOARD_ALLOW_DIRECT_BROKERS=1`, a fleet profile that points the browser straight at another broker bypasses the server, so the server can neither block nor record its changes. In read-only mode the browser still refuses those changes, but only the browser does. Use `DASHBOARD_BROKERS` instead.
:::

- **Development server.** `bun start` governs `/agent/*` only, because Vite proxies `/api/*` straight to Bunqueue.
- **Client address.** It is the address the dashboard server sees. Behind a proxy, set `TRUST_PROXY=1`. The server then trusts only the last `X-Forwarded-For` entry, so behind two proxies (CDN, then ingress) every client shares the address of the first one.
- **Memory window.** The page reaches every entry the agent keeps in memory, up to `DASHBOARD_AUDIT_CAPACITY`. Read the audit file for older ones.

## Related

- [Settings](/guide/settings): connection profiles, `(server)` nodes, and the clock used for timestamps.
- [Fleet](/guide/fleet): monitor every broker, including server-managed ones.
- [Configuration](/configuration): every environment variable and its default.
- [Docker](/deploy/docker): run the read-only container image.
