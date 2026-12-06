<div align="center">

<img src="./docs/logo.svg" alt="bunqueue dashboard" width="68" height="68" />

# bunqueue dashboard

**Cyber TUI web dashboard and local control plane for [Bunqueue](https://github.com/egeominotti/bunqueue). Manage queues, jobs, Kubernetes Active-Active HA clusters, flows, workflows, metrics, SQLite, S3 backups, and local brokers from your browser.**

<p>
  <a href="https://egeominotti.github.io/bunqueue-dashboard/"><strong>Live Demo</strong></a>
  &nbsp;·&nbsp;
  <a href="https://egeominotti.github.io/bunqueue-dashboard/docs/"><strong>Docs</strong></a>
  &nbsp;·&nbsp;
  <a href="https://egeominotti.github.io/bunqueue-dashboard/docs/quickstart"><strong>Quickstart</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/egeominotti/bunqueue-dashboard/releases"><strong>Downloads</strong></a>
  &nbsp;·&nbsp;
  <a href="https://egeominotti.github.io/bunqueue-dashboard/docs/llms.txt"><strong>llms.txt</strong></a>
</p>

<p>
  <a href="https://github.com/egeominotti/bunqueue-dashboard/actions/workflows/ci.yml"><img src="https://github.com/egeominotti/bunqueue-dashboard/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/bunqueue-dashboard"><img src="https://img.shields.io/npm/v/bunqueue-dashboard?color=ec4899&label=npm" alt="npm version" /></a>
  <a href="https://github.com/egeominotti/bunqueue-dashboard/releases/latest"><img src="https://img.shields.io/github/v/release/egeominotti/bunqueue-dashboard?color=db2777&label=release" alt="GitHub Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-34d399" alt="MIT License" /></a>
</p>

<a href="https://egeominotti.github.io/bunqueue-dashboard/">
  <img src="./docs/screenshots/overview.png" alt="bunqueue dashboard Cyber TUI overview showing live throughput spectrum, Active-Active cluster status, and queue health" width="100%" />
</a>

<sub>Click the screenshot to open the live demo in your browser. No local server required.</sub>

</div>

---

## Install in 10 seconds

Pick one command below. Every standalone option bundles the UI, the `/api/*` proxy, and the local control agent in a single process.

### macOS / Linux (single binary, no dependencies)

```bash
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh && bunqueue-dashboard --open
```

### Windows PowerShell (single binary)

```powershell
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex; bunqueue-dashboard --open
```

<sub>Verifies `SHA256SUMS` before installing and swaps the binary atomically. Supports `--version <tag>`, `--dir <path>`, and `--uninstall`.</sub>

### Zero-install with Bun (`bunx`)

```bash
bunx bunqueue-dashboard --open
```

### Docker / Docker Compose

```bash
docker run --rm -p 127.0.0.1:8080:80 \
  -e BUNQUEUE_URL=http://host.docker.internal:6790 \
  ghcr.io/egeominotti/bunqueue-dashboard:latest
```

Or launch **Bunqueue + Dashboard** together from the root [`docker-compose.yml`](./docker-compose.yml):

```bash
docker compose up -d
```

Open **`http://127.0.0.1:8080`**. With the native binary or `bunx`, go to **Control -> Server** and click **Start** to run Bunqueue locally with live logs, or connect directly to an existing broker or Kubernetes Service:

```bash
bunqueue-dashboard --url http://127.0.0.1:6790 --attach --open
```

### Install methods at a glance

| Method | Command | Local Control Agent & `/api` Proxy |
| --- | --- | :---: |
| **Native binary** (macOS, Linux, Windows) | `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh \| sh` | Yes |
| **Bun (`bunx`)** | `bunx bunqueue-dashboard --open` | Yes |
| **Docker** (multi-arch `amd64` + `arm64`) | `docker run --rm -p 127.0.0.1:8080:80 -e BUNQUEUE_URL=... ghcr.io/egeominotti/bunqueue-dashboard:latest` | `/api` proxy via `BUNQUEUE_URL` |
| **Docker Compose** (full stack) | `docker compose up -d` | `/api` proxy pre-wired |
| **From source** | `bun install && bun start` | Yes |

Supported CLI flags: `-p, --port`, `--host`, `-u, --url`, `--agent-port`, `--base-path`, `--attach`, `-o, --open`, `-v, --version`, `-h, --help`.

See the **[Deployment docs](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/)** for Kubernetes, PM2, systemd, reverse proxies, Vercel, Netlify, Cloudflare Pages, Fly.io, Railway, and Cloud Run.

---

## Features

All screens talk to **Bunqueue** over its HTTP API (`:6790`) plus the optional local loopback control agent (`:6800`).

| Area | What you get |
| --- | --- |
| **Cyber TUI (`bunqueue top` UX)** | Three themes: high-contrast `[cyber]` neon terminal (default), calm graphite `[dark]`, and `[light]` paper, all WCAG AA; 70x11 dot-matrix throughput spectrum, borderless load/heap bars, `1`-`8` quick-view keybar, `j`/`k`/`Enter`/`d` list navigation, and `Cmd+K` / `Ctrl+K` command palette. |
| **Kubernetes Active-Active HA & Fleet** | Automatic peer discovery via `GET /dashboard` (`bunqueue_brokers`) even behind a single Kubernetes Service VIP, live `CLUSTER online/total` header badge, deduplicated aggregate fleet telemetry, `Compact all (GC)`, plus an interactive **Kubernetes HA & KEDA** toolkit (`Deployment`, `ServiceMonitor`, KEDA `ScaledObject`, and PostgreSQL connection pool calculator). |
| **Queues & Jobs** | One-click pause/resume, active workers (`/queues/:q/workers`), priority histograms (`/queues/:q/priority-counts`), rate limits, concurrency, stall/DLQ config, groups and dedup controls, bulk enqueue up to 10,000 jobs (64 MiB JSON/NDJSON), full `RepeatOptions`, and a Job Inspector with payload, readable leveled logs, children, bounded `wait`, and Clone. |
| **Flows & Workflow Engine** | Interactive parent/child/dependency DAG viewer, all 5 `FlowProducer` modes, paginated `getDependencies`, Workflow executions (including `cancelled` state and guarded cancellation), signals, saga compensation, archive management, and zero-DDL PostgreSQL workflow storage. |
| **Observability & Diagnostics** | Fetch-based SSE event stream (with bearer auth), live throughput/latency percentiles (`p50`/`p95`/`p99`), 1h/24h/7d metric history, draining `/ready` probe state, `bunqueue doctor --deep` & `bunqueue top` CLI snippets, cross-node global search, failure diagnostics with automatic secret redaction, and Prometheus scrape/alert exports. |
| **Governance** | Server-enforced read-only viewer mode (`DASHBOARD_READ_ONLY=1`), an audit log of every change with who, what, target, and result (CSV export, optional JSON Lines file), server-managed brokers (`DASHBOARD_BROKERS`) with `connect-src 'self'` so every request passes the server, a failed-token lockout (`429`), Local or UTC timestamps, and a hashed `script-src` Content-Security-Policy. |
| **Operations** | `/-/healthz` and `/-/readyz` probes, Prometheus metrics at `/-/metrics` behind a bearer token, a non-root Docker image that runs with every capability dropped, and a Helm chart with Ingress, autoscaling, a PodDisruptionBudget and a `ServiceMonitor`. |
| **Server, SQLite, S3 & MCP** | Start/stop/restart local brokers, edit env vars with PostgreSQL HA presets, stream process logs, reload TLS certs with zero downtime (`SIGHUP`), run timeout-enforced read-only SQLite queries (CSV/JSON export), run S3 backups and stopped-only restores, and copy `bunqueue-mcp` configs (stdio or Streamable HTTP, SQLite or PostgreSQL workflow store). |

---

## Security and safety defaults

- **Loopback by default:** direct listeners bind to `127.0.0.1` with strict CORS, Origin allowlist, and Host allowlist against DNS rebinding. Remote or proxied deployments require both `AGENT_TOKEN` (`/agent/*`) and `BUNQUEUE_TOKEN` (`/api/*`) and fail closed with `403` if unset.
- **Memory-only secrets:** server tokens, agent tokens, S3 credentials, and alert channel URLs live in browser memory only (never `localStorage`, never `VITE_*` build variables).
- **External / Kubernetes mode:** set `BUNQUEUE_MANAGED=0` (or pass `--attach`) when Kubernetes, Docker, or systemd owns Bunqueue; local lifecycle buttons stay hidden and stopped-only backup restores return `409`.
- **Read-only and audit:** `DASHBOARD_READ_ONLY=1` refuses every change on the server with `403` (Docker image included), and every change made through the dashboard lands in the audit log at `/audit`. List extra brokers in `DASHBOARD_BROKERS` and the server proxies them under the same rules, while the CSP stops the browser from reaching any broker directly. See **[Audit log and read-only mode](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/audit)**.
- **Token lockout:** `10` wrong tokens in a minute from one address lock it out with `429` for `300` seconds on `/api`, `/brokers`, `/agent`, and `/-/metrics`.
- **Fail-closed mutations:** operations without upstream atomic preconditions (DLQ retry/remove/purge, completed-job requeue, Cancel, Discard, Drain, Clean, Obliterate) remain disabled in the UI. See **[Known Issues](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues)**.

---

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` / `BIND_ADDR` | `8080` / `127.0.0.1` | All-in-one HTTP server port and bind address |
| `BUNQUEUE_URL` | `http://localhost:6790` | Bunqueue HTTP API proxied at `/api/*` |
| `BUNQUEUE_MANAGED` | `1` | Set to `0` for attach-only mode against an external or K8s broker |
| `AGENT_PORT` | `6800` | Loopback port for the local control agent |
| `AGENT_TOKEN` | (none) | Required bearer token on `/agent/*` for remote or proxied access |
| `BUNQUEUE_TOKEN` | (none) | Required bearer token on `/api/*` for remote or proxied access |
| `AGENT_ALLOWED_ORIGINS` | (loopback) | Comma-separated allowed browser origins |
| `AGENT_ALLOWED_HOSTS` | (loopback) | Comma-separated allowed `Host` headers (required with `0.0.0.0`) |
| `TRUST_PROXY` | `0` | Set to `1` only when your reverse proxy overwrites `X-Forwarded-Host` |
| `BASE_PATH` | `/` | Runtime sub-path mount (for example `/internal/queue`) |
| `BUNQUEUE_DATA_PATH` | `./data/bunq.db` | Managed SQLite database path; the agent creates its parent folder on start |
| `DASHBOARD_READ_ONLY` | `0` | Set to `1` for a viewer deployment: every change gets `403` |
| `DASHBOARD_AUDIT_LOG` | (none) | Append every audited change as JSON Lines to this file |
| `DASHBOARD_AUDIT_CAPACITY` | `1000` | Audit entries kept in memory for the `/audit` page |
| `DASHBOARD_BROKERS` | (none) | Server-managed brokers, `id=url,...`, proxied at `/brokers/<id>/*` |
| `DASHBOARD_ALLOW_DIRECT_BROKERS` | (auto) | `1` lets the browser reach other brokers directly; off by default with brokers or read-only |
| `DASHBOARD_METRICS_TOKEN` | (none) | Bearer token for `/-/metrics` (without it, loopback clients only) |
| `DASHBOARD_AUTH_MAX_FAILURES` | `10` | Wrong tokens per address per minute before a `429` lockout (`0` turns it off) |
| `DASHBOARD_AUTH_LOCKOUT_SECONDS` | `300` | Length of the lockout |

Full reference: **[PM2 & All-in-One](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/pm2)** · **[Control Agent](https://egeominotti.github.io/bunqueue-dashboard/docs/agent)**

---

## Documentation

| Guide | What it covers |
| --- | --- |
| **[Quickstart](https://egeominotti.github.io/bunqueue-dashboard/docs/quickstart)** | Install with native binary, `bunx`, Docker, or from source |
| **[User Guide](https://egeominotti.github.io/bunqueue-dashboard/docs/user-guide)** | Tour of every dashboard screen and keyboard shortcut |
| **[Deployment](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/)** | Docker, Kubernetes HA, PM2, systemd, reverse proxies, and cloud platforms |
| **[Architecture & API Mapping](https://egeominotti.github.io/bunqueue-dashboard/docs/architecture)** | Data flow, feature slices, verified HTTP contracts, and `actionGates` |
| **[Control Agent](https://egeominotti.github.io/bunqueue-dashboard/docs/agent)** | Process lifecycle, TLS reload, SQLite worker isolation, and threat model |
| **[Testing & Verification](https://egeominotti.github.io/bunqueue-dashboard/docs/testing)** | Unit suites, PostgreSQL fleet runtime, native binaries, and Playwright E2E |
| **[Known Issues](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues)** | Active upstream constraints and intentional safety gates |

---

## Development

```bash
git clone https://github.com/egeominotti/bunqueue-dashboard.git
cd bunqueue-dashboard
bun install
bun start                # Control agent (:6800) + Vite dev server (:5273)
```

Run the verification suite locally:

```bash
bun run agent:check      # Format, 300-line cap, typecheck, Oxlint, harness (~1s)
bun run quality          # Full static, unit/coverage, and real Bunqueue runtime suites
bun run test:e2e:docs    # Playwright checks across all docs pages
```

See **[Development](https://egeominotti.github.io/bunqueue-dashboard/docs/development)** and **[CONTRIBUTING.md](./CONTRIBUTING.md)**.

---

## License

[MIT](./LICENSE) © Egeo Minotti
