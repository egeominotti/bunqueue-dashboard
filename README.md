<div align="center">

<img src="./docs/logo.svg" alt="bunqueue dashboard" width="68" height="68" />

# bunqueue dashboard

**The web dashboard for [Bunqueue](https://github.com/egeominotti/bunqueue). Watch queues and jobs live, fix failures, and run the server from your browser.**

<p>
  <a href="https://egeominotti.github.io/bunqueue-dashboard/"><strong>Live Demo</strong></a>
  &nbsp;·&nbsp;
  <a href="https://egeominotti.github.io/bunqueue-dashboard/docs/"><strong>Docs</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/egeominotti/bunqueue-dashboard/releases"><strong>Downloads</strong></a>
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

```bash
bunx bunqueue-dashboard --open
```

The dashboard opens on `http://127.0.0.1:8080`. No Bunqueue yet? Open **Control › Server** and press **Start**.

<details>
<summary><strong>Other ways to run it</strong>: native binary, Windows, Docker</summary>

**macOS / Linux** (single binary, no Bun needed)

```bash
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh && bunqueue-dashboard --open
```

**Windows PowerShell** (single binary)

```powershell
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex; bunqueue-dashboard --open
```

**Docker Compose** (Bunqueue and the dashboard, already connected)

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

- The installers verify `SHA256SUMS` before installing. To pin a release or uninstall, see [Quickstart](https://egeominotti.github.io/bunqueue-dashboard/docs/quickstart).
- On Linux, add `--add-host=host.docker.internal:host-gateway` to `docker run`.
- Docker images ship without the control agent, so they cannot start or stop Bunqueue. Use the binary or `bunx` for [Server control](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/server).

</details>

## Connect it to Bunqueue

| Your situation | What to do |
| --- | --- |
| Bunqueue already runs | `bunqueue-dashboard --attach --url http://127.0.0.1:6790 --open` |
| You have no Bunqueue yet | Open **Control › Server** and press **Start**. It runs `bunx bunqueue start`, so it needs [Bun](https://bun.sh). |
| Bunqueue asks for a token (`AUTH_TOKENS`) | Paste it in **Settings**. It stays in browser memory only. |
| You used Docker Compose | Nothing to do. It is already connected. |

`--attach` hides Start and Stop, because Docker, Kubernetes, or systemd runs Bunqueue. When that Bunqueue uses other ports, also set `HTTP_PORT` and `TCP_PORT` to them, so Workflow, Flow, and queue operations reach it.

Press <kbd>Cmd</kbd>+<kbd>K</kbd> (or <kbd>Ctrl</kbd>+<kbd>K</kbd>) to jump to any screen, queue, or job id. <kbd>1</kbd> to <kbd>8</kbd> switch views, <kbd>/</kbd> filters, <kbd>r</kbd> refreshes.

## What you can do

| Area | Highlights |
| --- | --- |
| **[Queues](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/queues) and [jobs](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/job-inspector)** | Pause and resume, rate limits and concurrency, bulk add up to 10,000 jobs, and a Job Inspector with payload, logs, children, and Clone. |
| **[Flows](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/flows) and [workflows](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/workflows)** | Dependency graphs, all `FlowProducer` modes, workflow executions, signals, and saga compensation. |
| **[Monitoring](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/metrics)** | Live throughput and `p50`/`p95`/`p99` latency, metric history, failure grouping, [alerts](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/alerts), and Prometheus exports. |
| **[Fleet](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/fleet)** | Up to 32 brokers side by side, with cluster health in the header and a Kubernetes HA and KEDA toolkit. |
| **[Server control](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/server)** | Start, stop, and restart Bunqueue, edit its configuration, tail its logs, and reload TLS certificates. |
| **[Data and backups](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/database)** | Read-only SQL with CSV and JSON export, [S3 backups](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/s3), and ready-to-copy `bunqueue-mcp` configs. |

The [User Guide](https://egeominotti.github.io/bunqueue-dashboard/docs/user-guide) walks through every screen.

## Run it for a team

**View-only dashboard.** Every change gets `403`, and the UI shows a read-only banner.

```bash
DASHBOARD_READ_ONLY=1 bunqueue-dashboard --attach --url http://queue.internal:6790
```

**Several brokers.** Switch between them from the sidebar or the command palette. **Fleet** shows them side by side.

```bash
DASHBOARD_BROKERS='eu=http://queue-eu:6790,us=http://queue-us:6790' \
  bunqueue-dashboard --attach --url http://queue-main:6790
```

**Behind a reverse proxy or on your LAN.** Remote requests get `403` until you set both tokens. Enter them in **Settings** once per browser session.

```bash
export AGENT_TOKEN=$(openssl rand -hex 32)       # keep both values:
export BUNQUEUE_TOKEN=$(openssl rand -hex 32)    # you enter them in Settings
export AGENT_ALLOWED_ORIGINS=https://dashboard.example.com
bunqueue-dashboard --attach --url http://127.0.0.1:6790
```

**Kubernetes.** The chart runs non-root under the `restricted` Pod Security profile, with probes wired.

```bash
helm install bunqueue-dashboard oci://ghcr.io/egeominotti/charts/bunqueue-dashboard \
  --set bunqueue.url=http://bunqueue:6790
```

Health checks answer on `/-/healthz` and `/-/readyz`. Prometheus metrics answer on `/-/metrics`, to local requests or with `DASHBOARD_METRICS_TOKEN`. Every change made through the dashboard is listed on the **Audit log** page.

Next: [Configuration](https://egeominotti.github.io/bunqueue-dashboard/docs/configuration) for every flag and variable, and [Deployment](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/) for nginx, PM2, systemd, and cloud platforms.

## Safe by default

- **Local only.** The server binds `127.0.0.1` and rejects unknown `Host` and `Origin` headers.
- **Secrets stay in memory.** Tokens, S3 credentials, and alert channel URLs are never written to `localStorage` or baked into the build.
- **Wrong tokens lock out.** After `10` wrong tokens in a minute, that address gets `429` for `300` seconds.
- **Risky actions stay off.** Operations Bunqueue cannot yet run safely in one step (DLQ retry, remove, and purge, completed-job requeue, Cancel, Discard, Drain, Clean, Obliterate) are disabled. See [Known Issues](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues).

## Troubleshooting

| You see | Fix |
| --- | --- |
| **Can't reach Bunqueue** (`502 bunqueue unreachable at ...`) | Start Bunqueue from **Control › Server**, or fix `--url`. |
| `403 Host not allowed` | Add the address you opened to `AGENT_ALLOWED_ORIGINS`. |
| `401` or `403` that asks for `BUNQUEUE_TOKEN` | Set `BUNQUEUE_TOKEN` and `AGENT_TOKEN` on the server, then enter them in **Settings**. |
| `does not match the agent-managed Bunqueue server` | With `--attach`, set `HTTP_PORT` and `TCP_PORT` to the ports of your Bunqueue. |
| A button is greyed out | Read-only mode or a safety gate. See [Known Issues](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues). |

More answers: [Troubleshooting](https://egeominotti.github.io/bunqueue-dashboard/docs/troubleshooting).

## Contributing

```bash
git clone https://github.com/egeominotti/bunqueue-dashboard.git && cd bunqueue-dashboard
bun install
bun start                # control agent (:6800) and Vite dev server (:5273)
bun run agent:check      # format, typecheck, lint, and harness checks before a pull request
```

See [Development](https://egeominotti.github.io/bunqueue-dashboard/docs/development) and [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE) © Egeo Minotti
