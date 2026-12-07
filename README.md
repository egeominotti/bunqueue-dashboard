<div align="center">

<img src="./docs/logo.svg" alt="bunqueue dashboard" width="68" height="68" />

# bunqueue dashboard

**The web dashboard for [Bunqueue](https://github.com/egeominotti/bunqueue). Watch queues and jobs live, fix failures, and run the server from your browser.**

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
  <img src="./docs/screenshots/overview.png" alt="bunqueue dashboard overview showing live throughput, cluster status, and queue health" width="100%" />
</a>

<sub>Click the screenshot to try the live demo. It runs in your browser, nothing to install.</sub>

</div>

---

## Quick start

### 1. Run it

Pick one. Each command serves the dashboard on **`http://127.0.0.1:8080`**.

**macOS / Linux** (single binary, no dependencies)

```bash
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh && bunqueue-dashboard --open
```

**Windows PowerShell** (single binary)

```powershell
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex; bunqueue-dashboard --open
```

**Bun** (nothing to install)

```bash
bunx bunqueue-dashboard --open
```

**Docker** (Bunqueue and the dashboard together)

```bash
curl -fsSLO https://raw.githubusercontent.com/egeominotti/bunqueue-dashboard/main/docker-compose.yml
docker compose up -d
```

**Docker** (dashboard only, next to a Bunqueue you already run)

```bash
docker run --rm -p 127.0.0.1:8080:80 \
  -e BUNQUEUE_URL=http://host.docker.internal:6790 \
  ghcr.io/egeominotti/bunqueue-dashboard:latest
```

<sub>The installers verify `SHA256SUMS` before installing. On Linux, add `--add-host=host.docker.internal:host-gateway` to the `docker run` command.</sub>

### 2. Connect it to Bunqueue

| Your situation | What to do |
| --- | --- |
| Bunqueue is already running | `bunqueue-dashboard --attach --url http://127.0.0.1:6790 --open` |
| You have no Bunqueue yet | Open **Control > Server** and press **Start**. It runs `bunx bunqueue start`, so it needs [Bun](https://bun.sh). |
| Bunqueue asks for a token (`AUTH_TOKENS`) | Paste it in **Settings**. It stays in browser memory only. |
| You started with Docker Compose | Nothing. It is already connected. |

`--attach` tells the dashboard that something else (Docker, Kubernetes, systemd) runs Bunqueue, so it hides Start and Stop.

### 3. Look around

Press <kbd>Cmd</kbd>+<kbd>K</kbd> (or <kbd>Ctrl</kbd>+<kbd>K</kbd>) and type what you are looking for: a screen, a queue, or a job id.

| Key | Action |
| --- | --- |
| <kbd>1</kbd> to <kbd>8</kbd> | Switch between the main views |
| <kbd>j</kbd> / <kbd>k</kbd>, then <kbd>Enter</kbd> | Move through a list and open the selected row |
| <kbd>/</kbd> | Focus the filter |
| <kbd>r</kbd> | Refresh now |

### What each option includes

| Option | Dashboard | `/api` proxy to Bunqueue | Control agent |
| --- | :---: | :---: | :---: |
| Native binary, `bunx`, or from source | Yes | Yes | Yes |
| Docker image | Yes | Yes, with `BUNQUEUE_URL` | No |

The control agent starts and stops a local Bunqueue, reads its SQLite database, and powers Flow and Workflow actions. Without it, [Server Control](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/server) is unavailable.

---

## Common setups

### View-only dashboard for the team

```bash
DASHBOARD_READ_ONLY=1 bunqueue-dashboard --attach --url http://queue.internal:6790
```

The server refuses every change with `403` and the UI shows a read-only banner. In Docker, pass `-e DASHBOARD_READ_ONLY=1`. Every change made through a writable dashboard is listed on the **Audit log** page. See [Audit log and read-only mode](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/audit).

### Several brokers in one dashboard

```bash
DASHBOARD_BROKERS='eu=http://queue-eu:6790,us=http://queue-us:6790' \
  bunqueue-dashboard --attach --url http://queue-main:6790
```

Each broker shows up as a node you can switch to from the sidebar footer or the command palette, and **Fleet** shows them side by side. Requests go through the dashboard server, so tokens, read-only mode, and the audit log cover every broker. To add brokers by hand instead, use **Settings > Add node**. See [Fleet](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/fleet).

### Behind a reverse proxy or on your LAN

```bash
export AGENT_TOKEN=$(openssl rand -hex 32)       # keep both values:
export BUNQUEUE_TOKEN=$(openssl rand -hex 32)    # you enter them in Settings
export AGENT_ALLOWED_ORIGINS=https://dashboard.example.com
bunqueue-dashboard --attach --url http://127.0.0.1:6790
```

Point the proxy at `127.0.0.1:8080` and keep the original `Host` header. Then enter both tokens in **Settings**, once per browser session. Without the tokens, remote requests get `403`.

- If Bunqueue itself uses `AUTH_TOKENS`, give `BUNQUEUE_TOKEN` the same value.
- With no proxy, add `--host 0.0.0.0` and list every origin people will type, such as `http://192.168.1.20:8080`.

See [PM2 & All-in-One](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/pm2) for nginx, PM2, and systemd examples.

### Kubernetes

```bash
helm install bunqueue-dashboard oci://ghcr.io/egeominotti/charts/bunqueue-dashboard \
  --set bunqueue.url=http://bunqueue:6790
```

The chart runs non-root under the `restricted` Pod Security profile, with probes already wired. Ingress, autoscaling, and a Prometheus `ServiceMonitor` are values you switch on. See [Kubernetes](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/kubernetes).

### Health checks and Prometheus metrics

```bash
curl http://127.0.0.1:8080/-/healthz    # liveness
curl http://127.0.0.1:8080/-/readyz     # readiness, 503 while shutting down
curl http://127.0.0.1:8080/-/metrics    # Prometheus text
```

Metrics answer local requests only. To scrape them from another host, set `DASHBOARD_METRICS_TOKEN` (16 characters or more) and send it as `Authorization: Bearer <token>`.

### Serve under a sub-path

```bash
bunqueue-dashboard --base-path /internal/queue
```

### Pin a release or uninstall

```bash
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh -s -- --version <tag>
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh -s -- --uninstall
```

More targets (Vercel, Netlify, Cloudflare Pages, Fly.io, Railway, Cloud Run) are in the [Deployment docs](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/).

---

## What you can do

| Area | Highlights |
| --- | --- |
| **[Queues](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/queues) and [jobs](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/job-inspector)** | Pause and resume, rate limits and concurrency, priority histograms, bulk add up to 10,000 jobs, and a Job Inspector with payload, logs, children, and Clone. |
| **[Flows](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/flows) and [workflows](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/workflows)** | Dependency graph viewer, all 5 `FlowProducer` modes, workflow executions, signals, and saga compensation. |
| **[Monitoring](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/metrics)** | Live throughput and `p50`/`p95`/`p99` latency, 1h/24h/7d history, event stream, global search, [alerts](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/alerts), and Prometheus exports. |
| **[Fleet](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/fleet) and Kubernetes HA** | Up to 32 brokers, automatic peer discovery behind one Kubernetes Service, cluster health in the header, and a Kubernetes HA and KEDA toolkit. |
| **[Server control](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/server)** | Start, stop, and restart Bunqueue, edit its configuration, tail process logs, and reload TLS certificates with no downtime. |
| **[SQLite](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/database), [S3](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/s3), and MCP** | Read-only SQL with CSV and JSON export, S3 backups and restores, and ready-to-copy `bunqueue-mcp` configs. |
| **[Team use](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/audit)** | Read-only viewer mode, an audit log with CSV export, server-managed brokers, health probes, Prometheus metrics, and a Helm chart. |
| **Look and feel** | Cyber, Dark, and Light themes (all WCAG AA), Local or UTC timestamps, a command palette, and keyboard shortcuts. |

The [User Guide](https://egeominotti.github.io/bunqueue-dashboard/docs/user-guide) walks through every screen.

---

## Configuration

Every flag has an environment variable, so the same settings work in a shell, a container, or a process manager.

| Flag | Environment variable | Default | What it does |
| --- | --- | --- | --- |
| `-p, --port` | `PORT` | `8080` | Port to listen on |
| `--host` | `BIND_ADDR` | `127.0.0.1` | Address to bind |
| `-u, --url` | `BUNQUEUE_URL` | `http://localhost:6790` | Bunqueue HTTP API, proxied at `/api/*` |
| `--attach` | `BUNQUEUE_MANAGED=0` | managed | Something else runs Bunqueue: hide Start and Stop |
| `--agent-port` | `AGENT_PORT` | `6800` | Loopback port of the control agent |
| `--base-path` | `BASE_PATH` | `/` | Serve under a sub-path, such as `/internal/queue` |
| `-o, --open` | | | Open the dashboard in your browser |
| `-v, --version` / `-h, --help` | | | Print the version or the help text |

**Remote access**

| Variable | Default | What it does |
| --- | --- | --- |
| `AGENT_TOKEN` | (none) | Bearer token for `/agent/*`. Required for remote or proxied access. |
| `BUNQUEUE_TOKEN` | (none) | Bearer token for `/api/*` and `/brokers/*`. Required for remote or proxied access. |
| `AGENT_ALLOWED_ORIGINS` | (loopback) | Comma-separated browser origins allowed to use the dashboard |
| `AGENT_ALLOWED_HOSTS` | (loopback) | Comma-separated allowed `Host` headers (required with `0.0.0.0`) |
| `TRUST_PROXY` | `0` | Set to `1` only when your reverse proxy overwrites `X-Forwarded-Host` |

**Governance and operations**

| Variable | Default | What it does |
| --- | --- | --- |
| `DASHBOARD_READ_ONLY` | `0` | `1` makes the dashboard view-only: every change gets `403` |
| `DASHBOARD_BROKERS` | (none) | Extra brokers the server proxies, as `id=url,...`, at `/brokers/<id>/*` |
| `DASHBOARD_ALLOW_DIRECT_BROKERS` | (auto) | `1` lets the browser reach other brokers directly. Off by default with brokers or read-only mode. |
| `DASHBOARD_AUDIT_LOG` | (none) | Also append every change to this file as JSON Lines |
| `DASHBOARD_AUDIT_CAPACITY` | `1000` | Changes kept in memory for the Audit log page |
| `DASHBOARD_METRICS_TOKEN` | (none) | Bearer token for `/-/metrics`. Without it, only local requests are answered. |
| `DASHBOARD_AUTH_MAX_FAILURES` | `10` | Wrong tokens per address per minute before a `429` lockout (`0` turns it off) |
| `DASHBOARD_AUTH_LOCKOUT_SECONDS` | `300` | Length of the lockout |
| `BUNQUEUE_DATA_PATH` | `./data/bunq.db` | SQLite file of the Bunqueue the dashboard starts for you |

Full reference: [PM2 & All-in-One](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/pm2) · [Control Agent](https://egeominotti.github.io/bunqueue-dashboard/docs/agent)

---

## Safe by default

- **Local only.** The server binds `127.0.0.1` and rejects unknown `Host` and `Origin` headers. Remote or proxied requests to `/api` and `/agent` get `403` until you set `BUNQUEUE_TOKEN` and `AGENT_TOKEN`.
- **Secrets stay in memory.** Tokens, S3 credentials, and alert channel URLs are never written to `localStorage` or baked into the build.
- **Wrong tokens lock out.** After `10` wrong tokens in a minute, that address gets `429` for `300` seconds.
- **Risky actions stay off.** Operations Bunqueue cannot yet run safely in one step (DLQ retry, remove, and purge, completed-job requeue, Cancel, Discard, Drain, Clean, Obliterate) are disabled in the UI. See [Known Issues](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues).
- **Changes are recorded.** Every change made through the dashboard lands in the audit log, with who, what, target, and result.

---

## Troubleshooting

| You see | What it means | Fix |
| --- | --- | --- |
| `command not found: bunqueue-dashboard` | The install folder is not on your `PATH` | Add `~/.local/bin` to `PATH`, or reinstall with `--dir <path>` |
| `bunqueue unreachable at ...` (`502`) | Nothing answers at the Bunqueue URL | Start Bunqueue, or fix `--url` |
| `403 Host not allowed` | You opened the dashboard through a name or IP it does not know | Add that origin to `AGENT_ALLOWED_ORIGINS` |
| `403` with `Set BUNQUEUE_TOKEN to expose it` | Remote access without tokens | Set `BUNQUEUE_TOKEN` and `AGENT_TOKEN` on the server |
| `401 A valid BUNQUEUE_TOKEN bearer token is required` | The browser has no token, or the wrong one | Enter it in **Settings** |
| `429 Too many failed sign-in attempts` | Too many wrong tokens from your address | Wait for the lockout to end, then use the right token |
| No Start button on **Server** | Attach mode, or the Docker image | Expected. Run the binary or `bunx` without `--attach` to manage a local Bunqueue. |
| A button is greyed out | Read-only mode, or a safety gate | See [Known Issues](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues) |
| Port `8080` is busy | Another program uses it | In a terminal the server picks the next free port and prints the URL. Otherwise pass `--port`. |

---

## Documentation

| Guide | What it covers |
| --- | --- |
| **[Quickstart](https://egeominotti.github.io/bunqueue-dashboard/docs/quickstart)** | Install with the native binary, `bunx`, Docker, or from source |
| **[User Guide](https://egeominotti.github.io/bunqueue-dashboard/docs/user-guide)** | Tour of every dashboard screen and keyboard shortcut |
| **[Deployment](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/)** | Docker, Kubernetes HA, PM2, systemd, reverse proxies, and cloud platforms |
| **[Configuration](https://egeominotti.github.io/bunqueue-dashboard/docs/configuration)** | Every flag and environment variable, with defaults |
| **[Troubleshooting](https://egeominotti.github.io/bunqueue-dashboard/docs/troubleshooting)** | Error message, cause, and fix |
| **[Audit log and read-only mode](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/audit)** | Viewer deployments, the audit log, server-managed brokers, and the token lockout |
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

Before opening a pull request:

```bash
bun run agent:check      # Format, 300-line cap, typecheck, Oxlint, harness (fast)
bun run quality          # Full static, unit/coverage, and real Bunqueue runtime suites
bun run test:e2e:docs    # Playwright checks across all docs pages
```

See **[Development](https://egeominotti.github.io/bunqueue-dashboard/docs/development)** and **[CONTRIBUTING.md](./CONTRIBUTING.md)**.

---

## License

[MIT](./LICENSE) © Egeo Minotti
