---
title: Control agent
description: "The local Bunqueue operator agent: process lifecycle, zero-downtime TLS reload, Flow/Workflow/Queue SDK bridges, backups, SQLite inspection, and its 5-layer security model."
---

# Control agent

Browsers cannot supervise OS processes, read local SQLite files, or speak Bunqueue's binary TCP protocol. The dashboard includes a local **control agent** (`agent/`, running on **Bun**) that manages a **Bunqueue** child process, hosts target-pinned SDK bridges (`FlowProducer`, `Workflow Engine`, `Queue`), executes serialized S3 backups, and serves isolated read-only SQLite inspection.

## Module layout

| Path | Responsibility |
| --- | --- |
| `agent/manager.ts` · `agent/manager/*` | `ProcessManager`: `start()`, `stop()`, `restart()`, `reloadTls()`, `getStatus()`, `getLogs()`, `getConfig()`, `setConfig()`, `dbStats()`, `withStoppedMaintenance()`. Spawns via `Bun.spawn` (no shell), captures stdout/stderr in a bounded ring buffer (flushing unterminated trailing chunks), escalates `SIGTERM` -> 8 s -> `SIGKILL`, separates `runningConfig` from editable `config`, guards transitions with a monotonic `procToken`, and enforces optimistic `configRevision` concurrency. |
| `agent/server.ts` · `agent/server/*` | Network-independent fetch handler, routing, streaming bounded JSON parsing (`jsonBody.ts`), error mapping, 5-layer auth/Origin/Host policy (`policy.ts`), and the shared `AgentLifecycleGate`. |
| `agent/db.ts` · `agent/db/*` | Read-only SQLite inspector. Opens disposable readonly handles with `PRAGMA busy_timeout = 2000`, disambiguates duplicate columns via `statement.declaredTypes` and a private `TEMP VIEW`, executes queries and exports in isolated child processes with enforceable timeouts, and streams CSV exports in 64 KiB slabs with row/byte caps and formula-injection escaping. |
| `agent/flow/*` | Official Bunqueue `FlowProducer` creates (`add`, `addBulk`, `addChain`, `addBulkThen`, `addTree`), `getFlow`, parent results, safe Flow Job reads/mutations, cursor-paginated `getDependencies`, and `waitUntilFinished` wired to both `request.signal` and the agent's `shutdownSignal`. |
| `agent/workflow/*` | Read-only SQLite/MessagePack execution observer plus a persistent official Workflow `Engine` (`initialize`, `reload`, `start`, `signal`, `recover`, saga compensation, terminal archive/cleanup). |
| `agent/queue/*` | Target-pinned `Queue` SDK bridge for live rate/concurrency/saturation readback, group controls, deduplication lookup/removal, bucketed metrics, and event-journal trimming. |
| `agent/backup/*` | Serialized, cancellable S3 backup runner. Source mode runs the installed CLI without a shell; compiled binaries run the same pinned command inside an embedded worker (`standaloneWorker.ts`) to prevent executable recursion. |
| `agent/logger.ts` | Zero-dependency, pino-compatible structured logger: colored TTY output interactively and NDJSON when piped (`LOG_LEVEL`, default `info`). |
| `agent/index.ts` | Thin `Bun.serve` entrypoint. Binds `127.0.0.1` only (`idleTimeout: 130`) and installs graceful `SIGINT`/`SIGTERM` shutdown that drains leases and stops the managed broker before exiting. |

## Saved server configuration

Both the source agent and the standalone binary persist `ServerConfig` to `AGENT_CONFIG_PATH` (default: `.bunqueue-dashboard/config.json` relative to the launch directory).

- Environment variables provide initial defaults only when no saved snapshot exists. Set `AGENT_CONFIG_PATH` to a stable absolute path for services and assign a separate file per agent.
- `PUT /control/config` validates the full change, writes and `fsync`s a private temporary file, then atomically renames it into place before updating memory. A failed save preserves memory and `configRevision`. Every restart initializes a random revision seed so stale browser tabs cannot overwrite post-restart settings.
- Corrupt or unsupported saved files halt startup explicitly (remove the file to fall back to environment defaults). Loading saved configuration never auto-starts the broker. Because `extraEnv` can hold secrets, POSIX files are created with mode `0600` in a `0700` directory (Windows inherits directory ACLs). Keep this directory private and outside version control.

## Security model {#security}

Because `PUT /control/config` sets the launch command and `POST /control/start` executes it, loopback binding alone is not enough. A malicious web page could otherwise use cross-origin requests or DNS rebinding for CSRF-to-RCE. The agent enforces five layers of defense:

| Layer | Enforcement |
| --- | --- |
| 1. Locked CORS | `Access-Control-Allow-Origin` is echoed only for allowlisted origins, never `*`. |
| 2. Origin allowlist | Requests with a disallowed `Origin` header receive `403` before reaching routing or `ProcessManager`. Non-browser local callers (`curl`, same process) omit `Origin` and keep working. |
| 3. Host allowlist (DNS-rebinding defense) | Requests with a missing, malformed, or non-allowlisted `Host` header (outside loopback `localhost`/`127.0.0.1`/`::1` plus `AGENT_ALLOWED_HOSTS`, and `AGENT_ALLOWED_ORIGINS` hostnames in the all-in-one server) receive `403`. Both `Host` and `Origin` are checked before `OPTIONS` preflight returns `204`. |
| 4. Constant-time bearer authentication | `AGENT_TOKEN` is checked with `crypto.timingSafeEqual` via `Authorization: Bearer <token>` or `X-Agent-Token`. On loopback, it guards mutations (`POST`/`PUT`) plus `GET /control/config` and `GET /control/status` (which include `extraEnv` secrets), leaving other local reads zero-config. On non-loopback or reverse-proxied all-in-one deployments, it applies to every `/agent/*` route (including logs, status, and SQLite reads) and fails closed with `403` when unset. Tokens live in browser memory only and must never be placed in `VITE_*` build variables. |
| 5. Managed-target pinning & body caps | SDK and backup routes accept only the server target owned by this `ProcessManager`. Streaming JSON readers reject oversized bodies before parsing: 8 KiB for Queue operations, 64 KiB for config, backup, and DB queries, and 1 MiB for Flow/Workflow payloads. |

With `DASHBOARD_READ_ONLY=1`, a sixth rule sits after authentication: every state-changing request gets `403 { ok: false, readOnly: true }` before routing, and every change (allowed, failed or blocked) is recorded in the audit trail.

Whenever a token is required, a failed-token lockout runs before the comparison: an address that sends a wrong or missing `AGENT_TOKEN` `10` times within a minute gets `429` with `Retry-After` for `300` seconds, even with the right token. The dashboard server applies the same lockout to `BUNQUEUE_TOKEN` on `/api/*` and `/brokers/*` and to the metrics token.

::: warning Reverse proxies, `BIND_ADDR`, and separate `/api/*` auth
- A proxy preserving the public `Host` must allowlist it in `AGENT_ALLOWED_HOSTS` or `AGENT_ALLOWED_ORIGINS`. A Host-rewriting proxy must allowlist its rewritten raw `Host`, overwrite `X-Forwarded-Host` with the external authority, and set `TRUST_PROXY=1`. Any non-loopback or proxied signal activates all-route `AGENT_TOKEN` enforcement.
- Only the all-in-one server reads `BIND_ADDR`. With `BIND_ADDR=0.0.0.0`, list every LAN or public hostname/IP explicitly in `AGENT_ALLOWED_HOSTS` (or full origins in `AGENT_ALLOWED_ORIGINS`).
- Remote or proxied all-in-one deployments independently gate `/api/*` with `BUNQUEUE_TOKEN` (failing closed with `403` if unset). Because `Authorization` is forwarded unchanged, a broker using `AUTH_TOKENS` must accept that same token.
- Do not expose port `6800` directly. `bun run agent` (`agent/index.ts`) is strictly a loopback tool; expose remote dashboards through the all-in-one server behind TLS and auth.
:::

## Configuration & environment variables {#configuration}

`ServerConfig` has shape `{ command, httpPort, tcpPort, dataPath, extraEnv }`. Validation is atomic: unknown keys, empty commands, invalid or colliding ports (`1-65535`, `httpPort !== tcpPort`), or non-string `extraEnv` values fail with HTTP `400`.

The agent splits `command` without a shell (honoring balanced single or double quotes for paths with spaces; backslashes stay literal) and injects `HTTP_PORT`, `TCP_PORT`, storage variables, and `extraEnv`. When `BUNQUEUE_STORAGE_DRIVER=postgres` or `BUNQUEUE_POSTGRES_URL` is set, inherited SQLite path aliases are stripped automatically and SQLite-only routes (`/db/*`, `/backup/*`) return HTTP `409`.

| Variable | Default | Scope & purpose |
| --- | --- | --- |
| `AGENT_PORT` | `6800` | Loopback port for `bun run agent` |
| `AGENT_CONFIG_PATH` | `.bunqueue-dashboard/config.json` | Persistent config snapshot path |
| `AGENT_TOKEN` | _(unset)_ | Bearer / `X-Agent-Token` secret for agent auth |
| `AGENT_ALLOWED_ORIGINS` | `http://localhost:5273,http://127.0.0.1:5273` | Additional comma-separated allowed CORS origins |
| `AGENT_ALLOWED_HOSTS` | `localhost,127.0.0.1,::1` | Additional comma-separated allowed `Host` names |
| `BUNQUEUE_START_CMD` | `bunx bunqueue start` (pinned version in `package.json`) | Default broker launch command (e.g. `bun run ../src/main.ts` in dev) |
| `BUNQUEUE_MANAGED` | `1` | Set `0` for external attach-only mode (probes `BUNQUEUE_URL`, disables lifecycle/config mutations and backup restore) |
| `BUNQUEUE_URL` | `http://127.0.0.1:6790` | Upstream broker URL for external mode or all-in-one `/api` proxy |
| `BUNQUEUE_TOKEN` | _(unset)_ | Bearer token for external health probes and remote/proxied `/api/*` access |
| `HTTP_PORT` | `6790` | Default managed broker HTTP port |
| `TCP_PORT` | `6789` | Default managed broker TCP port |
| `BUNQUEUE_DATA_PATH` | `./data/bunq.db` | Default managed SQLite database path (parent folder created on start) |
| `TLS_CERT_FILE` · `TLS_KEY_FILE` | _(unset)_ | Managed broker TLS cert/key; auto-enables SDK TCP TLS and `POST /control/reload-tls` |
| `BUNQUEUE_AGENT_TCP_TLS` | _(auto)_ | Set `true` when the broker command passes `--tls-cert`/`--tls-key` flags instead of env vars |
| `BUNQUEUE_AGENT_TCP_CA_FILE` | _(unset)_ | Absolute path to private CA PEM for SDK TCP bridges and HTTPS health probes (also enables TLS) |
| `BUNQUEUE_WORKFLOW_MODULE` | _(unset)_ | Absolute path to user module registering Workflow Engine handlers |
| `TRUST_PROXY` | `0` | All-in-one server: trust `X-Forwarded-Host` from a Host-rewriting reverse proxy, and the last `X-Forwarded-For` entry (the one the proxy appended) as the client for audit and lockout |
| `BIND_ADDR` | `127.0.0.1` | All-in-one server listen address |
| `LOG_LEVEL` | `info` | Structured logger level (`trace`..`fatal`) |
| `DASHBOARD_READ_ONLY` | `0` | `1` refuses every state-changing `/agent/*` and `/api/*` request with `403` (strict boolean; invalid values stop startup) |
| `DASHBOARD_AUDIT_LOG` | _(unset)_ | Append every audited change as one JSON line to this file (mode `0600`) |
| `DASHBOARD_AUDIT_CAPACITY` | `1000` | Audit entries kept in memory for `GET /audit` (`10` to `100000`) |
| `DASHBOARD_AUTH_MAX_FAILURES` | `10` | Wrong tokens per address per minute before a `429` lockout (`0` to `1000`; `0` turns it off) |
| `DASHBOARD_AUTH_LOCKOUT_SECONDS` | `300` | Lockout length (`10` to `86400`) |
| `DASHBOARD_BROKERS` | _(unset)_ | All-in-one server: server-managed brokers `id=url,...`, proxied at `/brokers/<id>/*` with the `/api/*` rules |
| `DASHBOARD_ALLOW_DIRECT_BROKERS` | _(auto)_ | All-in-one server: `1` keeps direct browser connections to other brokers; off by default with `DASHBOARD_BROKERS` or read-only mode (CSP `connect-src 'self'`) |
| `DASHBOARD_METRICS_TOKEN` | _(unset)_ | All-in-one server: bearer token for `/-/metrics` (at least 16 characters); without it, metrics are served to loopback clients only |

## Native TLS & zero-downtime reload

Queue Operations, FlowProducer, and Workflow Engine share one authenticated loopback TCP configuration (`127.0.0.1`):

- Setting `TLS_CERT_FILE` or `TLS_KEY_FILE` (or `BUNQUEUE_AGENT_TCP_CA_FILE`, or `BUNQUEUE_AGENT_TCP_TLS=true` when passing CLI TLS flags) enables verified TLS automatically.
- Certificates must cover `127.0.0.1`. Certificate verification is always enabled and fails closed on invalid config. `extraEnv` overrides inherited environment variables, including explicit empty strings. Changing TLS settings recreates the persistent Workflow connection on next use.
- The status health probe switches to HTTPS automatically and trusts `BUNQUEUE_AGENT_TCP_CA_FILE` when set. Browser and HTTP proxy HTTPS trust is configured separately via `BUNQUEUE_URL`.

### Zero-downtime TLS reload (`POST /control/reload-tls`)

On POSIX hosts running Bunqueue, `POST /control/reload-tls` sends `SIGHUP` to the managed child process to reload rotated TLS certificates in place without dropping active connections. The agent enforces three preconditions:

- Rejects Windows (`win32`) explicitly because `SIGHUP` is not supported.
- Rejects when the managed server is stopped, shutting down, killed, or already exited (`exitCode !== null`), translating `ESRCH` races into a clean not-running error.
- Requires both `TLS_CERT_FILE` and `TLS_KEY_FILE` to be non-empty in the running process environment (`runningConfig.extraEnv` or inherited `process.env`).

## Endpoints (`http://127.0.0.1:6800`)

### Process lifecycle & configuration

| Method · Path | Behavior |
| --- | --- |
| `GET /control/status` | `{ managementMode, status, generation, configRevision, pid, startedAt, exitCode, healthy, version, storageMode, postgresTarget?, postgresNamespace?, config, runningConfig, db, ... }`. External mode adds `reachable`, `externalUrl`, `healthStatus`, `healthError`. `db` reports `{ path, exists, size, walSize, shmSize, totalSize, mtimeMs }`. |
| `POST /control/start` | Spawns the managed broker and returns updated status. |
| `POST /control/stop` | Closes Workflow Engine, sends `SIGTERM` then `SIGKILL` after 8 s, and returns status. |
| `POST /control/restart` | Closes Workflow Engine, stops, restarts, and returns status. |
| `POST /control/reload-tls` | Sends `SIGHUP` on POSIX when `TLS_CERT_FILE` and `TLS_KEY_FILE` are configured; returns `{ ok: true, reloaded: true, signal: "SIGHUP" }`. |
| `GET /control/logs` | `{ lines: [{ seq, ts, stream, line }] }` from the process log ring buffer. |
| `GET /control/config` | Current `ServerConfig` plus `configRevision`. |
| `PUT /control/config` | Atomically validates and saves config (with optional `expectedRevision` CAS check). Changes to a running broker apply on next start or restart. |

### Operational & SDK bridge families

| Prefix | Endpoints & behavior |
| --- | --- |
| `/flows/*` | `POST /flows/create`, `GET /flows/tree`, `POST /flows/results`, `GET /flows/jobs/:id/:op` (including cursor/count paginated `getDependencies`), `GET /flows/jobs/:id/waitUntilFinished` (1-60,000 ms, cancelled via `AbortSignal.any([request.signal, shutdownSignal])`), and `POST /flows/jobs/:id/:op` (safe mutations only; `updateData`, `retry`, `remove`, and `removeUnprocessedChildren` are rejected). |
| `/workflows/*` | Read-only SQLite/MessagePack reads (`GET /workflows/stats`, `GET /workflows`, `GET /workflows/:id`) plus live Engine controls (`GET /workflows/runtime`, idempotent `POST /workflows/runtime/initialize`, `reload`, `start`, `signal`, `recover`, `resume-compensation`, `abandon-compensation`, and terminal-only `archive` / `cleanup`). Status GETs never import user modules or alter Engine state. |
| `/queue-operations/*` | Live limits and saturation (`limits`), group inspection and pause/resume/rate/concurrency mutations (`groups*`), deduplication lookup/removal (`deduplication*`), paged bucketed metrics (`metrics`), and bounded event-journal trimming (`events/trim`). |
| `/backup/*` | SQLite-only S3 CLI runner: `GET /backup/status`, `GET /backup/list`, `POST /backup/configure` (whitelisted `S3_*` keys only), `POST /backup/now`, and `POST /backup/restore` (stopped-server lease plus unchanged database snapshot evidence required). |
| `/audit` | `GET /audit?limit=&after=` returns `{ ok, readOnly, persistent, capacity, latestSeq, entries }`, newest first. Each entry is `{ seq, at, surface, method, path, status, outcome, durationMs, client }`; bodies, query strings, and tokens are never stored. Guarded like `GET /control/config`: `AGENT_TOKEN` is required on loopback when set. See [Audit log and read-only mode](guide/audit.md). |
| `/db/*` | SQLite-only read-only inspector: `GET /db/info`, `GET /db/tables`, `GET /db/tables/:t` (sorted/filtered rows), `GET /db/tables/:t/schema`, `GET /db/tables/:t/cell`, `GET /db/tables/:t/export` (64 KiB slab-streamed CSV), and `POST /db/query` (read-only `SELECT`/`WITH`/`EXPLAIN`/`VALUES`/`PRAGMA` allowlist, 500-row cap, 5 s worker timeout). |

See [API mapping](api-mapping.md) for exact query parameters, request bodies, and fail-closed rules.

## Verification

`test/manager.test.ts` exercises real child-process lifecycles, live config edits, `dbStats()`, log streaming, TLS reload guards, and concurrent stop/start races. `test/agent-server.test.ts` verifies CORS, Origin/Host allowlists, CSRF-to-RCE rejection, loopback vs network token gating, and lifecycle-gate serialization without binding a port.

`bun run test:e2e` runs real Bunqueue TLS (`test:e2e:tls`), SQLite migration, Flow, Workflow, Queue SDK, and 3-broker PostgreSQL Fleet suites. `bun run test:package` installs the packed npm tarball in an isolated consumer directory and probes both the direct agent and the `/agent` bridge.
