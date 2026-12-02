<div align="center">

<img src="./docs/logo.svg" alt="bunqueue dashboard" width="68" height="68" />

# bunqueue dashboard

**Web UI and local control plane for [Bunqueue](https://github.com/egeominotti/bunqueue). Manage queues, jobs, flows, workflows, metrics, SQLite, S3 backups, and the Bunqueue process from your browser.**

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
  <img src="./docs/screenshots/overview.png" alt="bunqueue dashboard overview screen showing queue health and live job activity" width="100%" />
</a>

<sub>Click the screenshot to open the live demo in your browser. No local server needed.</sub>

</div>

---

## Quickstart

Pick the fastest install method for your environment. All standalone methods serve the UI, proxy `/api/*` to your Bunqueue server, and run the local control agent in one process.

### Native binary (macOS / Linux, no Bun required)

```bash
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh
bunqueue-dashboard --open
```

Windows PowerShell:

```powershell
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex
bunqueue-dashboard --open
```

The installer verifies `SHA256SUMS` before installing and replaces binaries atomically. Pin a release with `--version <tag>` or remove it with `--uninstall`.

### With `bunx` (if Bun is already installed)

```bash
bunx bunqueue-dashboard --open
```

### With Docker

```bash
docker run --rm -p 127.0.0.1:8080:80 \
  -e BUNQUEUE_URL=http://host.docker.internal:6790 \
  ghcr.io/egeominotti/bunqueue-dashboard:latest
```

Or launch Bunqueue and the dashboard together using the root [`docker-compose.yml`](./docker-compose.yml):

```bash
docker compose up -d
```

Open **`http://127.0.0.1:8080`**. With the native binary or `bunx`, open **Control -> Server** and press **Start** to run Bunqueue locally with live logs, or pass `--url http://127.0.0.1:6790 --attach` to connect to an external broker.

### Install options

| Method | How to run | Control Agent & `/api` Proxy |
| --- | --- | :---: |
| **Native binary** (recommended, 5 platforms) | `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh \| sh` | Yes |
| **bunx / npm** | `bunx bunqueue-dashboard --open` | Yes |
| **Docker** (multi-arch Caddy image) | `docker run --rm -p 8080:80 -e BUNQUEUE_URL=... ghcr.io/egeominotti/bunqueue-dashboard:latest` | `/api` proxy via `BUNQUEUE_URL` |
| **Docker Compose** (Bunqueue + Dashboard) | `docker compose up -d` | `/api` proxy wired automatically |
| **From source** | `bun install && bun start` | Yes |

### Common CLI flags

```bash
bunqueue-dashboard --port 9000 --url http://127.0.0.1:6790 --attach --open
```

Supported flags: `-p, --port`, `--host`, `-u, --url`, `--agent-port`, `--base-path`, `--attach`, `-o, --open`, `-v, --version`, `-h, --help`.

See the **[Deployment docs](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/)** for Docker Compose, Kubernetes, PM2, systemd, reverse proxies, Vercel, Netlify, Cloudflare Pages, Fly.io, Railway, and Cloud Run.

---

## What it covers

All screens talk to **Bunqueue** over its public HTTP API (`:6790`) plus a local loopback control agent (`:6800`).

| Area | Included screens and controls |
| --- | --- |
| **Queues** | Fleet-wide counts, one-click pause/resume, active workers per queue (`/queues/:q/workers`), priority histograms (`/queues/:q/priority-counts`), rate limits, concurrency, stall/DLQ config, and Queue SDK group/dedup controls. |
| **Jobs** | Single and bulk enqueue up to 10,000 jobs (64 MiB JSON/NDJSON) with full `RepeatOptions` (`pattern` or `every`, `tz`, `limit`, `startDate`, `endDate`, `immediately`, `offset`, `jobId`), `backoff.maxDelay`, `stallTimeout`, `stackTraceLimit`, and `dedup`. Inspector with payload, result, stack trace, logs, children, `progressMessage`, bounded Wait, and Clone. |
| **Flows & Workflows** | Interactive parent/child/dependency DAG viewer, all 5 `FlowProducer` creation modes, paginated `getDependencies`, plus Workflow Engine executions, signals, saga compensation, and archive management. |
| **Observability** | Fetch-based SSE event stream (supports bearer auth), 60-second throughput and backlog charts with hover crosshairs, `push`/`pull`/`ack` latency percentiles (`p50`/`p95`/`p99`), retained 1h/24h/7d metric history, cross-profile search, failure signature grouping, and Prometheus scrape/alert exports. |
| **Server & Fleet** | Start, stop, restart, edit launch env vars, stream process logs, and reload TLS certs via `SIGHUP` with zero downtime. Save up to 32 named profiles and monitor shared PostgreSQL namespaces from `/fleet`. |
| **Data, Backups & MCP** | Timeout-enforced read-only SQLite browser and `SELECT`-only query runner (CSV/JSON export), S3 backups and stopped-only guarded restores, and ready-to-copy `bunqueue-mcp` configs (stdio and Streamable HTTP, default tools plus opt-in Workflow and Agent tools). |
| **Navigation** | Press `⌘K` / `Ctrl+K` to jump to any screen, job ID, custom ID, queue, global search, or broker profile. Press `/` to search and `r` to refresh. Dark and Light themes meet WCAG AA contrast. |

---

## Security and safety limits

Direct listeners bind to `127.0.0.1` only, with locked CORS, an Origin allowlist, and a Host allowlist to block DNS rebinding. When exposed over LAN or behind a reverse proxy, `/agent/*` requires `AGENT_TOKEN` and `/api/*` requires `BUNQUEUE_TOKEN` (both return `403` if unset).

Server tokens, agent tokens, S3 keys, and alert channel URLs stay in browser memory only. They are never saved to `localStorage` and never placed in `VITE_*` build variables.

When systemd, Docker, or Kubernetes owns Bunqueue, run the dashboard with `BUNQUEUE_MANAGED=0`. Process lifecycle controls are hidden and stopped-only backup restores return `409`.

Operations where Bunqueue lacks atomic generation, state, or reverse-dependency checks (DLQ retry, DLQ remove/purge, completed-job requeue, Cancel, Discard, Drain, Clean, Obliterate) stay disabled in the UI instead of risking silent corruption. See **[Known Issues](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues)** for every verified limit.

---

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` / `BIND_ADDR` | `8080` / `127.0.0.1` | All-in-one HTTP server port and bind address |
| `BUNQUEUE_URL` | `http://localhost:6790` | Bunqueue HTTP API proxied at `/api/*` |
| `BUNQUEUE_MANAGED` | `1` | Set to `0` for attach-only mode against an external broker |
| `AGENT_PORT` | `6800` | Loopback port for the local control agent |
| `AGENT_TOKEN` | (none) | Required bearer token on `/agent/*` for remote or proxied access |
| `BUNQUEUE_TOKEN` | (none) | Required bearer token on `/api/*` for remote or proxied access |
| `AGENT_ALLOWED_ORIGINS` | (loopback) | Comma-separated allowed browser origins |
| `AGENT_ALLOWED_HOSTS` | (loopback) | Comma-separated allowed `Host` headers (required with `0.0.0.0`) |
| `TRUST_PROXY` | `0` | Set to `1` only when your reverse proxy overwrites `X-Forwarded-Host` |
| `BASE_PATH` | `/` | Runtime sub-path mount (for example `/internal/queue`) |

Full reference: **[PM2 & All-in-One](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/pm2)** · **[Control Agent](https://egeominotti.github.io/bunqueue-dashboard/docs/agent)**

---

## Documentation

| Guide | What it covers |
| --- | --- |
| **[Quickstart](https://egeominotti.github.io/bunqueue-dashboard/docs/quickstart)** | Running via `bunx`, binary, Docker, or source |
| **[User Guide](https://egeominotti.github.io/bunqueue-dashboard/docs/user-guide)** | Guide to all sidebar screens |
| **[Deployment](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/)** | Docker, Kubernetes, PM2, systemd, reverse proxies, and cloud platforms |
| **[Architecture & API Mapping](https://egeominotti.github.io/bunqueue-dashboard/docs/architecture)** | Data flow, feature slices, verified HTTP shapes, and `actionGates` |
| **[Control Agent](https://egeominotti.github.io/bunqueue-dashboard/docs/agent)** | Process lifecycle, native TCP TLS, SQLite reader isolation, and security |
| **[Testing & Verification](https://egeominotti.github.io/bunqueue-dashboard/docs/testing)** | Unit tests, runtime suites, PostgreSQL fleet, and Playwright E2E |
| **[Known Issues](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues)** | Active upstream constraints and design limits |

---

## Development

```bash
git clone https://github.com/egeominotti/bunqueue-dashboard.git
cd bunqueue-dashboard
bun install
bun start                # Control agent (:6800) + Vite dev server (:5273)
```

Run the full check suite locally:

```bash
bun run quality          # Version pin, 300-line cap, typecheck, Oxlint, fmt, build, docs, audit, unit & runtime E2E
bun run test:e2e:docs    # Playwright checks across all docs pages
```

See **[Development](https://egeominotti.github.io/bunqueue-dashboard/docs/development)** and **[CONTRIBUTING.md](./CONTRIBUTING.md)**.

---

## License

[MIT](./LICENSE) © Egeo Minotti
