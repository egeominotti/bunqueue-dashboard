---
title: Configuration
description: Look up every CLI flag, environment variable, and build-time setting of the all-in-one server, the Docker image, and the static build.
---

# Configuration

Every setting of the dashboard, grouped by where it applies. CLI flags override environment variables.

## All-in-one server

Applies to `bunqueue-dashboard`: the native binary, `bunx bunqueue-dashboard`, or a source checkout.

### Flags

<div class="bq-flags">

| Flag | Variable | Purpose |
| --- | --- | --- |
| `-p, --port` | `PORT` | Port to listen on. Default `8080`. |
| `--host` | `BIND_ADDR` | Address to bind. Default `127.0.0.1`. |
| `-u, --url` | `BUNQUEUE_URL` | Bunqueue HTTP API, proxied at `/api/*`. Default `http://localhost:6790`. |
| `--start` | | Start Bunqueue when none answers. This is the default in a terminal without `--url`. |
| `--attach` | `BUNQUEUE_MANAGED=0` | Something else runs Bunqueue: never start it, and hide Start and Stop. |
| `--agent-port` | `AGENT_PORT` | Loopback port of the control agent. Default `6800`. |
| `--base-path` | `BASE_PATH` | Serve under a sub-path, such as `/internal/queue`. Default `/`. |
| `-o, --open` | | Open the dashboard in your browser. |
| `-v, --version` | | Print the version and exit. |
| `-h, --help` | | Print the help text and exit. |

</div>

`bunqueue-dashboard update` replaces the native program with the latest release, after checking its SHA-256.

In an interactive terminal, if port `8080` is busy and you set neither `--port` nor `PORT`, the server picks the next free loopback port and prints the URL.

### Remote access

Loopback access needs none of these. Any other access needs both tokens. See [PM2 & All-in-One](/deploy/pm2#remote-access).

| Variable | Default | Purpose |
| --- | --- | --- |
| `AGENT_TOKEN` | unset | Bearer token for `/agent/*`. Required for remote or proxied access. |
| `BUNQUEUE_TOKEN` | unset | Bearer token for `/api/*` and `/brokers/*`. Required for remote or proxied access. Forwarded to Bunqueue. |
| `AGENT_ALLOWED_ORIGINS` | loopback | Comma-separated browser origins allowed to use the dashboard. Their hosts are allowed too. |
| `AGENT_ALLOWED_HOSTS` | loopback | Extra comma-separated `Host` headers to accept |
| `TRUST_PROXY` | `0` | `1` trusts `X-Forwarded-Host`, and the last `X-Forwarded-For` entry as the client address. Set it only behind a proxy that overwrites those headers. |

### Governance and operations

| Variable | Default | Purpose |
| --- | --- | --- |
| `DASHBOARD_READ_ONLY` | `0` | `1` refuses every change on `/api/*`, `/brokers/*` and `/agent/*` with `403` |
| `DASHBOARD_AUDIT_LOG` | unset | Also append every change to this file as JSON Lines (mode `0600`) |
| `DASHBOARD_AUDIT_CAPACITY` | `1000` | Changes kept in memory for the Audit log page (`10` to `100000`) |
| `DASHBOARD_BROKERS` | unset | Extra brokers the server proxies, as `id=url,...`, at `/brokers/<id>/*` (up to 32) |
| `DASHBOARD_ALLOW_DIRECT_BROKERS` | auto | `1` lets the browser reach other brokers directly. Off by default with managed brokers or read-only mode. |
| `DASHBOARD_METRICS_TOKEN` | unset | Bearer token for `/-/metrics`, at least 16 characters. Without it, only loopback clients can read metrics. |
| `DASHBOARD_AUTH_MAX_FAILURES` | `10` | Wrong tokens per address per minute before a `429` lockout (`0` to `1000`; `0` turns it off) |
| `DASHBOARD_AUTH_LOCKOUT_SECONDS` | `300` | Length of the lockout (`10` to `86400`) |

`DASHBOARD_READ_ONLY` and `DASHBOARD_ALLOW_DIRECT_BROKERS` are strict booleans: `1`, `true`, `yes`, `on`, or `0`, `false`, `no`, `off`. Any other value stops startup. Details: [Audit & Read-only](/guide/audit).

### Managed Bunqueue

These apply to the Bunqueue process the dashboard starts from [Server Control](/guide/server). With `--attach`, only `HTTP_PORT` and `TCP_PORT` matter: set them to the ports of the attached Bunqueue, so Workflow, Flow, and queue operations reach it.

| Variable | Default | Purpose |
| --- | --- | --- |
| `BUNQUEUE_START_CMD` | `builtin` | Launch command. `builtin` runs the Bunqueue that ships with the dashboard, reachable only from this computer unless `HOST` says otherwise. |
| `HTTP_PORT` | `6790` | HTTP port of the managed Bunqueue |
| `TCP_PORT` | `6789` | TCP port of the managed Bunqueue |
| `BUNQUEUE_DATA_PATH` | `~/.bunqueue-dashboard/bunqueue.db` | SQLite file. The agent creates the parent folder on start. An existing `./data/bunq.db` in the launch directory stays in use. |
| `TLS_CERT_FILE`, `TLS_KEY_FILE` | unset | TLS certificate and key. Setting both enables SDK TCP TLS and the TLS reload action. |
| `BUNQUEUE_AGENT_TCP_TLS` | auto | Set `true` when the launch command passes `--tls-cert` and `--tls-key` as flags instead of the two variables |
| `BUNQUEUE_AGENT_TCP_CA_FILE` | unset | Absolute path to a private CA PEM for SDK TCP bridges and HTTPS health probes |
| `BUNQUEUE_WORKFLOW_MODULE` | unset | Absolute path to the module that registers your Workflow Engine handlers |
| `AGENT_CONFIG_PATH` | `~/.bunqueue-dashboard/config.json` | Where the agent saves the launch configuration (`0600`). Use one path per agent. An existing `.bunqueue-dashboard/config.json` in the launch directory stays in use. |

### Logging

| Variable | Default | Purpose |
| --- | --- | --- |
| `LOG_LEVEL` | `info` | `trace`, `debug`, `info`, `warn`, `error`, or `fatal` |
| `LOG_FORMAT` | auto | `json` forces NDJSON logs even in an interactive terminal |

## Docker image

Applies to `ghcr.io/egeominotti/bunqueue-dashboard`. The image has no control agent, so the agent and managed-Bunqueue variables do not apply.

| Variable | Default | Purpose |
| --- | --- | --- |
| `BUNQUEUE_URL` | unset | Bunqueue HTTP API to proxy at `/api/*`, as `http(s)://host[:port]`. Unset serves the static dashboard only. |
| `PORT` | `80` | Port to listen on. Use one above `1023` to run as a non-root user. |
| `DASHBOARD_READ_ONLY` | `0` | `1` refuses every change on `/api/*` and `/brokers/*` with `403` |
| `DASHBOARD_BROKERS` | unset | Extra brokers, as `id=url,...`, proxied at `/brokers/<id>/*` (up to 32). Needs `BUNQUEUE_URL`. |
| `DASHBOARD_ALLOW_DIRECT_BROKERS` | auto | `1` lets the browser reach other brokers directly |
| `DASHBOARD_METRICS_TOKEN` | unset | Bearer token for `/-/metrics`: 16 to 256 characters from `A-Z a-z 0-9 . _ ~ + / = -`. Unset turns metrics off (`404`). |

The root `docker-compose.yml` adds `DASHBOARD_PORT` (`8080`), `BUNQUEUE_HTTP_PORT` (`6790`), `BUNQUEUE_TCP_PORT` (`6789`), and `BUNQUEUE_AUTH_TOKENS`. Helm values are listed in [Kubernetes](/deploy/kubernetes#values).

## Static build

Read at build time by `bun run build` and compiled into public JavaScript.

| Variable | Purpose |
| --- | --- |
| `VITE_BUNQUEUE_URL` | Default Bunqueue URL, such as `https://queue.example.com`. Operators can still change it in [Settings](/guide/settings). |
| `VITE_BASE` | Base path with a trailing slash, such as `/dashboard/` |

::: danger Never put secrets in `VITE_*`
Build-time values end up in public bundles. Keep `AUTH_TOKENS`, `BUNQUEUE_TOKEN`, and `AGENT_TOKEN` out of every `VITE_*` variable.
:::

## Paths the server exposes

All paths sit under `BASE_PATH`.

| Path | Purpose | Served by |
| --- | --- | --- |
| `/api/*` | Proxy to `BUNQUEUE_URL` | All-in-one server, Docker image |
| `/brokers/<id>/*` | Proxy to a broker from `DASHBOARD_BROKERS` | All-in-one server, Docker image |
| `/agent/*` | Control agent bridge | All-in-one server |
| `/-/healthz` | Liveness: `200` while the server runs | All-in-one server, Docker image |
| `/-/readyz` | Readiness. The all-in-one server answers `503` once shutdown starts. | All-in-one server, Docker image |
| `/-/metrics` | Prometheus metrics | All-in-one server, Docker image |
| `/-/config` | Managed brokers and connection policy, read by the UI at startup | All-in-one server, Docker image |

## Related

- [Quickstart](/quickstart): the settings most people need, in context.
- [PM2 & All-in-One](/deploy/pm2): run the server as a service and open it to a network.
- [Control Agent](/agent): what the agent does and how it is secured.
- [Troubleshooting](/troubleshooting): what each startup and HTTP error means.
