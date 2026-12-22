---
title: Control agent
description: Look up the modules, security model, environment variables, TLS reload rules, and endpoints of the local Bunqueue control agent.
---

# Control agent

The control agent (`agent/`) is a local Bun process that does what a browser cannot. This reference covers its modules, security model, configuration, and endpoints.

Browsers cannot supervise OS processes, read local SQLite files, or speak Bunqueue's binary TCP protocol. The agent manages one Bunqueue child process, hosts target-pinned SDK bridges (`FlowProducer`, Workflow `Engine`, `Queue`), runs serialized S3 backups, and serves isolated read-only SQLite inspection.

## Module layout

| Path | Responsibility |
| --- | --- |
| `agent/index.ts` | Thin `Bun.serve` entrypoint that binds `127.0.0.1` only (`idleTimeout: 130`). Its `SIGINT` and `SIGTERM` shutdown drains leases and stops the managed broker before exit. |
| `agent/manager.ts`, `agent/manager/*` | `ProcessManager`: the managed child process, its config, and its logs. |
| `agent/server.ts`, `agent/server/*` | Network-independent fetch handler, routing, streaming bounded JSON parsing (`jsonBody.ts`), and error mapping. Holds the security policy (`policy.ts`) and the shared `AgentLifecycleGate`. |
| `agent/governance/*` | Read-only mode, audit trail, and the failed-token lockout. |
| `agent/db.ts`, `agent/db/*` | Read-only SQLite inspector. Queries and exports run in isolated child processes with enforceable timeouts. |
| `agent/flow/*` | Official Bunqueue `FlowProducer` bridge and safe Flow Job reads and mutations. |
| `agent/workflow/*` | Read-only SQLite and MessagePack execution observer, plus a persistent official Workflow `Engine`. |
| `agent/queue/*` | Target-pinned `Queue` SDK bridge. |
| `agent/backup/*` | Serialized, cancellable S3 backup runner. |
| `agent/logger.ts` | Zero-dependency, pino-compatible structured logger: colored output on a TTY, NDJSON when piped. |

::: details Module details

| Module | Detail |
| --- | --- |
| `ProcessManager` methods | `start()`, `stop()`, `restart()`, `reloadTls()`, `getStatus()`, `getLogs()`, `getConfig()`, `setConfig()`, `dbStats()`, `withStoppedMaintenance()` |
| `ProcessManager` process | Spawns with `Bun.spawn` and no shell. Stops with `SIGTERM`, then `SIGKILL` after 8 s. |
| `ProcessManager` logs | Captures stdout and stderr in a bounded ring buffer and flushes unterminated trailing chunks. |
| `ProcessManager` state | Separates `runningConfig` from the editable `config`. Guards transitions with a monotonic `procToken` and enforces optimistic `configRevision` concurrency. |
| `agent/db` handles | Disposable read-only handles with `PRAGMA busy_timeout = 2000`. Duplicate columns are disambiguated through `statement.declaredTypes` and a private `TEMP VIEW`. |
| `agent/db` CSV | Streams exports in 64 KiB slabs with row and byte caps and formula-injection escaping. |
| `agent/flow` | Creates (`add`, `addBulk`, `addChain`, `addBulkThen`, `addTree`), `getFlow`, parent results, and cursor-paginated `getDependencies`. `waitUntilFinished` is wired to `request.signal` and the agent's `shutdownSignal`. |
| `agent/workflow` Engine | `initialize`, `reload`, `start`, `signal`, `cancel`, `recover`, saga compensation, terminal archive and cleanup. Reads both native `v1` workflow blobs (`0xd4 0x76 0x01`) and legacy MessagePack records. |
| `agent/queue` | Live rate, concurrency, and saturation readback, group controls, deduplication lookup and removal, bucketed metrics, and event-journal trimming |
| `agent/backup` | Source mode spawns the pinned Bunqueue CLI directly without a shell (`processExecutor.ts`). Compiled binaries execute the same pinned CLI inside an isolated `--bq-cli` subprocess (`standaloneCli.ts`) without executable recursion. |

:::

## Saved server configuration

The source agent and the standalone binary both persist `ServerConfig` to `AGENT_CONFIG_PATH`. The source agent defaults to `.bunqueue-dashboard/config.json` in the launch directory. The all-in-one server defaults to the same file in the home folder of the user, unless the launch directory already has one.

| Rule | Detail |
| --- | --- |
| Environment defaults | Environment variables supply initial values only when no saved snapshot exists. |
| Atomic save | `PUT /control/config` validates the full change, writes and `fsync`s a private temporary file, then renames it into place before it updates memory. |
| Failed save | Memory and `configRevision` stay unchanged. |
| Revision seed | Every restart starts from a random revision seed, so a stale browser tab cannot overwrite settings saved after the restart. |
| Corrupt file | A corrupt or unsupported saved file stops startup. Remove the file to fall back to the environment defaults. |
| No auto-start | Loading a saved configuration never starts the broker. |
| File permissions | On POSIX, the file is created with mode `0600` in a `0700` directory, because `extraEnv` can hold secrets. Windows inherits the directory ACLs. |

For a service, set `AGENT_CONFIG_PATH` to a stable absolute path, and give each agent its own file. Keep the directory private and outside version control.

## Security model {#security}

`PUT /control/config` sets the launch command and `POST /control/start` executes it. Loopback binding alone is not enough: a malicious web page could use cross-origin requests or DNS rebinding to turn CSRF into remote code execution. The agent enforces five layers.

| Layer | Enforcement |
| --- | --- |
| 1. Locked CORS | `Access-Control-Allow-Origin` is echoed only for allowlisted origins, never `*`. |
| 2. Origin allowlist | A disallowed `Origin` header gets `403` before routing or `ProcessManager`. Local callers without `Origin` (`curl`, same process) keep working. |
| 3. Host allowlist | A missing, malformed, or non-allowlisted `Host` header gets `403`. This is the DNS-rebinding defense. |
| 4. Constant-time bearer authentication | `AGENT_TOKEN` is compared with `crypto.timingSafeEqual`. Send it as `Authorization: Bearer <token>` or `X-Agent-Token`. |
| 5. Managed-target pinning and body caps | SDK and backup routes accept only the server target that this `ProcessManager` owns. Streaming JSON readers reject oversized bodies before parsing. |

| Detail | Rule |
| --- | --- |
| Allowed hosts | Loopback (`localhost`, `127.0.0.1`, `::1`) plus `AGENT_ALLOWED_HOSTS`. The all-in-one server also allows the hostnames in `AGENT_ALLOWED_ORIGINS`. |
| Preflight | `Host` and `Origin` are both checked before an `OPTIONS` preflight returns `204`. |
| Token on loopback | Guards mutations (`POST`, `PUT`) plus `GET /control/config` and `GET /control/status` (both include `extraEnv` secrets) and `GET /audit`. Other local reads need no setup. |
| Token on non-loopback or proxied all-in-one deployments | Required on every `/agent/*` route, including logs, status, and SQLite reads. Fails closed with `403` when `AGENT_TOKEN` is unset. |
| Token storage | Browser memory only. Never put a token in a `VITE_*` build variable. |
| Body caps | 8 KiB for Queue operations, 64 KiB for config, backup, and DB queries, 1 MiB for Flow and Workflow payloads. |

### Read-only mode and lockout

| Rule | Behavior |
| --- | --- |
| Read-only mode | With `DASHBOARD_READ_ONLY=1`, every state-changing request gets `403 { ok: false, readOnly: true }` after authentication and before routing. |
| Audit trail | Every change is recorded, whether it was allowed, failed, or blocked. |
| Failed-token lockout | An address that sends a wrong or missing `AGENT_TOKEN` `10` times within a minute gets `429` with `Retry-After` for `300` seconds, even with the right token. |
| Lockout order | The lockout runs before the token comparison, whenever a token is required. |
| Lockout scope | The dashboard server applies the same lockout to `BUNQUEUE_TOKEN` on `/api/*` and `/brokers/*`, and to the metrics token. |

### Reverse proxies and `BIND_ADDR`

::: danger Do not expose port 6800
`bun run agent` (`agent/index.ts`) is a loopback tool. Expose a remote dashboard through the all-in-one server, behind TLS and authentication.
:::

| Setup | Rule |
| --- | --- |
| Proxy that preserves the public `Host` | Allowlist that host in `AGENT_ALLOWED_HOSTS` or `AGENT_ALLOWED_ORIGINS`. |
| Proxy that rewrites `Host` | Allowlist the rewritten raw `Host`, overwrite `X-Forwarded-Host` with the external authority, and set `TRUST_PROXY=1`. |
| Any non-loopback or proxied signal | Turns on `AGENT_TOKEN` enforcement for all routes. |
| `BIND_ADDR=0.0.0.0` | Only the all-in-one server reads `BIND_ADDR`. List every LAN or public hostname or IP in `AGENT_ALLOWED_HOSTS`, or full origins in `AGENT_ALLOWED_ORIGINS`. |
| Remote or proxied `/api/*` | Gated separately by `BUNQUEUE_TOKEN`, and fails closed with `403` when it is unset. |
| Broker with `AUTH_TOKENS` | `Authorization` is forwarded unchanged, so the broker must accept the same token. |

## Configuration {#configuration}

### `ServerConfig`

`ServerConfig` has the shape `{ command, httpPort, tcpPort, dataPath, extraEnv }`.

| Rule | Detail |
| --- | --- |
| Validation | Atomic. Unknown keys, an empty command, invalid ports (outside `1-65535`), colliding ports (`httpPort === tcpPort`), or a non-string `extraEnv` value fail with HTTP `400`. |
| Command parsing | The agent splits `command` without a shell. Balanced single or double quotes keep paths with spaces together, and backslashes stay literal. |
| Injected environment | `HTTP_PORT`, `TCP_PORT`, the storage variables, and `extraEnv`. |
| PostgreSQL storage | With `BUNQUEUE_STORAGE_DRIVER=postgres` or `BUNQUEUE_POSTGRES_URL`, inherited SQLite path aliases are stripped. The SQLite-only routes (`/db/*`, `/backup/*`) return HTTP `409`. |

### Environment variables

[Configuration](/configuration) is the complete list of settings for the all-in-one server, including its CLI flags.

**Agent**

| Variable | Default | Purpose |
| --- | --- | --- |
| `AGENT_PORT` | `6800` | Loopback port for `bun run agent` |
| `AGENT_CONFIG_PATH` | `.bunqueue-dashboard/config.json` | Path of the persistent config snapshot |
| `AGENT_TOKEN` | _(unset)_ | Bearer or `X-Agent-Token` secret for agent auth |
| `AGENT_ALLOWED_ORIGINS` | `http://localhost:5273,http://127.0.0.1:5273` | Additional allowed CORS origins, comma-separated |
| `AGENT_ALLOWED_HOSTS` | `localhost,127.0.0.1,::1` | Additional allowed `Host` names, comma-separated |
| `LOG_LEVEL` | `info` | Structured logger level, `trace` to `fatal` |
| `LOG_FORMAT` | _(unset)_ | `json` forces NDJSON output on a TTY |

**Managed broker**

| Variable | Default | Purpose |
| --- | --- | --- |
| `BUNQUEUE_START_CMD` | `builtin` | Default broker launch command. `builtin` runs the Bunqueue version pinned in `package.json` without a download, with `HOST` set to `127.0.0.1` unless you set it. In development, for example `bun run ../src/main.ts`. |
| `BUNQUEUE_MANAGED` | `1` | `0` selects external attach-only mode: the agent probes `BUNQUEUE_URL` and disables lifecycle and config mutations and backup restore. |
| `BUNQUEUE_URL` | `http://localhost:6790` | Upstream broker URL for external mode and for the all-in-one `/api` proxy |
| `BUNQUEUE_TOKEN` | _(unset)_ | Bearer token for external health probes and for remote or proxied `/api/*` access |
| `HTTP_PORT` | `6790` | Default HTTP port of the managed broker |
| `TCP_PORT` | `6789` | Default TCP port of the managed broker |
| `BUNQUEUE_DATA_PATH` | `./data/bunq.db` | Default SQLite database path of the managed broker. The parent folder is created on start. |

**TLS and SDK bridges**

| Variable | Default | Purpose |
| --- | --- | --- |
| `TLS_CERT_FILE`, `TLS_KEY_FILE` | _(unset)_ | TLS certificate and key of the managed broker. Turn on SDK TCP TLS and `POST /control/reload-tls`. |
| `BUNQUEUE_AGENT_TCP_TLS` | _(auto)_ | Set `true` when the broker command passes `--tls-cert` and `--tls-key` flags instead of environment variables |
| `BUNQUEUE_AGENT_TCP_CA_FILE` | _(unset)_ | Absolute path to a private CA PEM for the SDK TCP bridges and HTTPS health probes. Also turns on TLS. |

**Workflow Engine**

| Variable | Default | Purpose |
| --- | --- | --- |
| `BUNQUEUE_WORKFLOW_MODULE` | _(unset)_ | Absolute path to the user module that registers Workflow Engine handlers |
| `BUNQUEUE_WORKFLOW_QUEUE_NAME` | `__wf:steps` | Queue used for workflow steps (1 to 256 printable characters) |
| `BUNQUEUE_WORKFLOW_CONCURRENCY` | `5` | Workflow Engine concurrency, an integer from `1` to `1000` |
| `BUNQUEUE_WORKFLOW_POSTGRES_URL` | _(unset)_ | PostgreSQL URL for workflow state. Must start with `postgres://` or `postgresql://`. |
| `BUNQUEUE_WORKFLOW_POSTGRES_NAMESPACE` | `default` | Namespace for PostgreSQL workflow state (1 to 128 printable characters) |

The TLS and Workflow variables are read from `extraEnv` first, then from the inherited environment.

**All-in-one server and governance**

| Variable | Default | Purpose |
| --- | --- | --- |
| `BIND_ADDR` | `127.0.0.1` | Listen address of the all-in-one server |
| `TRUST_PROXY` | `0` | All-in-one server: trust `X-Forwarded-Host` from a Host-rewriting reverse proxy. Also use the last `X-Forwarded-For` entry (the one the proxy appended) as the client for audit and lockout. |
| `DASHBOARD_READ_ONLY` | `0` | `1` refuses every state-changing `/agent/*` and `/api/*` request with `403`. Strict boolean: an invalid value stops startup. |
| `DASHBOARD_AUDIT_LOG` | _(unset)_ | Append every audited change as one JSON line to this file (mode `0600`) |
| `DASHBOARD_AUDIT_CAPACITY` | `1000` | Audit entries kept in memory for `GET /audit` (`10` to `100000`) |
| `DASHBOARD_AUTH_MAX_FAILURES` | `10` | Wrong tokens per address per minute before a `429` lockout (`0` to `1000`). `0` turns the lockout off. |
| `DASHBOARD_AUTH_LOCKOUT_SECONDS` | `300` | Lockout length (`10` to `86400`) |
| `DASHBOARD_BROKERS` | _(unset)_ | All-in-one server: server-managed brokers as `id=url,...`, proxied at `/brokers/<id>/*` with the `/api/*` rules |
| `DASHBOARD_ALLOW_DIRECT_BROKERS` | _(auto)_ | All-in-one server: `1` keeps direct browser connections to other brokers. Off by default with `DASHBOARD_BROKERS` or read-only mode (CSP `connect-src 'self'`). |
| `DASHBOARD_METRICS_TOKEN` | _(unset)_ | All-in-one server: bearer token for `/-/metrics`, at least 16 characters. Without it, metrics are served to loopback clients only. |

## TLS and zero-downtime reload

Queue Operations, FlowProducer, and the Workflow Engine share one authenticated loopback TCP configuration (`127.0.0.1`).

| Topic | Rule |
| --- | --- |
| When TLS turns on | `TLS_CERT_FILE` or `TLS_KEY_FILE` is set, or `BUNQUEUE_AGENT_TCP_CA_FILE` is set, or `BUNQUEUE_AGENT_TCP_TLS=true` (for CLI TLS flags). |
| Certificate | Must cover `127.0.0.1`. Verification is always on and fails closed on invalid config. |
| `extraEnv` | Overrides inherited environment variables, including explicit empty strings. |
| Workflow connection | Changing TLS settings recreates the persistent Workflow connection on next use. |
| Status health probe | Switches to HTTPS automatically and trusts `BUNQUEUE_AGENT_TCP_CA_FILE` when set. |
| Browser and HTTP proxy trust | Configured separately, through `BUNQUEUE_URL`. |

### `POST /control/reload-tls`

On a POSIX host, `POST /control/reload-tls` sends `SIGHUP` to the managed child process. Bunqueue reloads rotated TLS certificates in place and keeps active connections open. The agent rejects the request in three cases.

| Case | Reason |
| --- | --- |
| Windows (`win32`) | `SIGHUP` is not supported. |
| The managed server is stopped, shutting down, killed, or already exited (`exitCode !== null`) | There is no process to signal. An `ESRCH` race becomes a clean not-running error. |
| `TLS_CERT_FILE` or `TLS_KEY_FILE` is empty in the running process environment (`runningConfig.extraEnv` or inherited `process.env`) | Both are required for a reload. |

## Endpoints (`http://127.0.0.1:6800`)

[API Mapping](/api-mapping) has the exact query parameters, request bodies, and fail-closed rules.

### Process lifecycle and configuration

| Request | Behavior |
| --- | --- |
| `GET /control/status` | Returns process state, config, and database stats. See the status fields below. |
| `POST /control/start` | Spawns the managed broker and returns the updated status. |
| `POST /control/stop` | Closes the Workflow Engine, sends `SIGTERM`, then `SIGKILL` after 8 s, and returns the status. |
| `POST /control/restart` | Closes the Workflow Engine, stops, starts, and returns the status. |
| `POST /control/reload-tls` | Sends `SIGHUP` on POSIX when `TLS_CERT_FILE` and `TLS_KEY_FILE` are configured. Returns `{ ok: true, reloaded: true, signal: "SIGHUP" }`. |
| `GET /control/logs` | `{ lines: [{ seq, ts, stream, line }] }` from the process log ring buffer. |
| `GET /control/config` | Current `ServerConfig` plus `configRevision`. |
| `PUT /control/config` | Validates and saves the config atomically, with an optional `expectedRevision` CAS check. A change to a running broker applies on the next start or restart. |

::: details `GET /control/status` fields

```text
{ managementMode, status, generation, configRevision, pid, startedAt,
  exitCode, healthy, version, storageMode, postgresTarget?,
  postgresNamespace?, config, runningConfig, db, ... }
```

| Field | Content |
| --- | --- |
| `db` | `{ path, exists, size, walSize, shmSize, totalSize, mtimeMs, lastWriteMs }`. `mtimeMs` is the main file; `lastWriteMs` includes the WAL |
| External mode additions | `reachable`, `externalUrl`, `healthStatus`, `healthError` |

:::

### Bridge and operational routes

| Prefix | Requests | Rules |
| --- | --- | --- |
| `/flows/*` | `POST /flows/create`, `GET /flows/tree`, `POST /flows/results`, `GET` and `POST /flows/jobs/:id/:op`, `GET /flows/jobs/:id/waitUntilFinished` | `getDependencies` paginates by cursor and count. `POST` accepts safe mutations only: `updateData`, `retry`, `remove`, and `removeUnprocessedChildren` are rejected. |
| `/workflows/*` reads | `GET /workflows/stats`, `GET /workflows`, `GET /workflows/:id`, `GET /workflows/runtime` | Read-only SQLite and MessagePack reads, plus runtime readiness. A status `GET` never imports a user module or alters Engine state. |
| `/workflows/*` controls | `GET /workflows/runtime/health`, `POST /workflows/runtime/{initialize,reload}`, `POST /workflows/{start,recover,archive,cleanup}`, `POST /workflows/:id/{signal,cancel,resume-compensation,abandon-compensation}` | Live Engine calls that need the managed server running. `initialize` is idempotent, and `archive` and `cleanup` accept terminal executions only. |
| `/queue-operations/*` | `limits`, `groups*`, `group-list`, `deduplication*`, `metrics`, `events/trim` | Live limits and saturation, paged group discovery by status, group inspection with pause, resume, rate, and expiring concurrency mutations, deduplication lookup and removal, paged bucketed metrics, and bounded event-journal trimming. |
| `/relay/*` | `GET /relay`, `GET /relay/:ns/{counts,nodes,subscriptions,patterns,retained,connections}` | Read-only Relay introspection over raw TCP commands: no publish, retained delete, or sweep. Pages hold at most 100 rows, and retained data leaves the agent as a 1,024-character preview. |
| `/backup/*` | `GET /backup/status`, `GET /backup/list`, `POST /backup/configure`, `POST /backup/now`, `POST /backup/restore` | SQLite-only S3 CLI runner. `configure` accepts whitelisted `S3_*` keys only, and `restore` needs a stopped-server lease plus evidence of an unchanged database snapshot. When the only problem is missing required `S3_*` settings, `status` and `list` answer HTTP `200` with `{ ok: false, error }`; `now` still fails with HTTP `400`. |
| `/audit` | `GET /audit?limit=&offset=&after=&outcome=&q=` | Returns `{ ok, readOnly, persistent, capacity, latestSeq, total, counts, entries }`, newest first. `outcome` (`ok`, `failed`, `blocked`) and `q` (free text) filter, `limit` (up to `1000`) and `offset` page through the matches. Guarded like `GET /control/config`. |
| `/db/*` | `GET /db/info`, `GET /db/tables`, `GET /db/tables/:t` (sorted and filtered rows), `.../schema`, `.../cell`, `.../export`, and `POST /db/query` | SQLite-only, read-only. `export` streams CSV in 64 KiB slabs. |

- `waitUntilFinished` waits 1 to 60,000 ms and is cancelled through `AbortSignal.any([request.signal, shutdownSignal])`.
- `POST /db/query` allows only `SELECT`, `WITH`, `EXPLAIN`, `VALUES`, and `PRAGMA`, with a 500-row cap and a 5 s worker timeout.
- An audit entry is `{ seq, at, surface, method, path, status, outcome, durationMs, client }`, plus `broker` for a change sent to a server-managed broker. Bodies, query strings, and tokens are never stored.
- [Audit & Read-only](/guide/audit) describes the operator view of `/audit`.

## Verification

| Check | What it proves |
| --- | --- |
| `test/manager.test.ts` | Real child-process lifecycles, live config edits, `dbStats()`, log streaming, TLS reload guards, and concurrent stop and start races. |
| `test/agent-server.test.ts` | CORS, Origin and Host allowlists, CSRF-to-RCE rejection, loopback versus network token gating, and lifecycle-gate serialization, without binding a port. |
| `bun run test:e2e` | Real Bunqueue TLS (`test:e2e:tls`), SQLite migration, Flow, Workflow, Queue SDK, and 3-broker PostgreSQL Fleet suites. |
| `bun run test:package` | Installs the packed npm tarball in an isolated consumer directory and probes both the direct agent and the `/agent` bridge. |
