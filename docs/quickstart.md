---
title: Quickstart
description: Install and start bunqueue dashboard in one command via the verified native installer, bunx, or Docker Compose.
---

# Quickstart

Install and start **bunqueue dashboard** in seconds. To explore the UI before installing anything, open the [live demo](https://egeominotti.github.io/bunqueue-dashboard/) in your browser.

## 1. Install and start

### Native installer (recommended, no Bun required)

Downloads the matching platform binary from GitHub Releases, verifies `SHA256SUMS`, and installs atomically.

::: code-group

```bash [macOS / Linux]
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh
bunqueue-dashboard --open
```

```powershell [Windows PowerShell]
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex
bunqueue-dashboard --open
```

```bash [bunx (requires Bun)]
bunx bunqueue-dashboard --open
```

```bash [Docker Compose (Bunqueue + Dashboard)]
docker compose up -d
# Opens on http://127.0.0.1:8080 already connected to Bunqueue
```

:::

On interactive terminals, if port `8080` is already busy and you did not pass `--port` or `PORT`, the server automatically picks the next free loopback port and prints the URL in the startup summary.

To pin a specific release or uninstall with the native installer:

```bash
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh -s -- --version <tag>
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh -s -- --uninstall
```

### Global install with Bun

```bash
bun add -g bunqueue-dashboard
bunqueue-dashboard --open
```

### From source

```bash
git clone https://github.com/egeominotti/bunqueue-dashboard.git
cd bunqueue-dashboard
bun install
bun start
```

`bun start` launches both processes together and stops both on `Ctrl+C`:

| Service | Local URL | Role |
| --- | --- | --- |
| Dashboard | `http://localhost:5273` | Vite dev UI (`/api/*` proxied to `:6790`) |
| Control Agent | `http://127.0.0.1:6800` | Process lifecycle, SDK bridges, and SQLite reader |

## 2. Connect or start Bunqueue

### Launch Bunqueue from the UI

Open **[Server Control](/guide/server)** (`/server`), review the launch command, and press **Start**. Process output streams live below the config form.

### Connect to existing servers

Open **[Settings](/guide/settings)** (`/settings`) and add a profile for each Bunqueue API and paired control agent (up to 32 profiles). Tokens stay in browser memory only.

### Attach to an external broker (Docker, Kubernetes, systemd)

Pass `--attach` (or set `BUNQUEUE_MANAGED=0`) so process controls are hidden and stopped-only backup restores are rejected:

```bash
bunqueue-dashboard --attach --url http://127.0.0.1:6790 --port 8080
```

### CLI flags reference

| Flag | Environment variable | Default | Purpose |
| --- | --- | --- | --- |
| `-p, --port <port>` | `PORT` | `8080` | HTTP port to listen on |
| `--host <addr>` | `BIND_ADDR` | `127.0.0.1` | Bind address |
| `-u, --url <url>` | `BUNQUEUE_URL` | `http://localhost:6790` | Upstream Bunqueue HTTP API |
| `--agent-port <port>` | `AGENT_PORT` | `6800` | Loopback control agent port |
| `--base-path <path>` | `BASE_PATH` | `/` | Runtime sub-path mount (e.g. `/internal/queue`) |
| `--attach` | `BUNQUEUE_MANAGED=0` | managed | Attach-only mode for an external broker |
| `-o, --open` | (none) | off | Open the dashboard in your default browser |
| `-v, --version` | (none) | (none) | Print version and exit |
| `-h, --help` | (none) | (none) | Show CLI usage and exit |

Set `LOG_FORMAT=json` to force machine-parseable NDJSON logs even on a TTY.

::: warning Exposing beyond localhost
Loopback access works with zero configuration. Any LAN or reverse-proxied setup returns `403` until you configure `AGENT_TOKEN` (for `/agent/*`), `BUNQUEUE_TOKEN` (for `/api/*`), and an explicit Host/Origin allowlist (`AGENT_ALLOWED_ORIGINS` and `AGENT_ALLOWED_HOSTS`). See [PM2 & All-in-One Deployment](/deploy/pm2).
:::

## 3. Keyboard shortcuts

Press **`⌘K` / `Ctrl+K`** anywhere to open the command palette. From there you can jump to any screen, inspect a job by ID or custom ID, open a queue, run global search, or switch broker profiles.

On list views, press **`/`** to focus the filter input and **`r`** to refresh immediately.

## Next steps

<DocCards :columns="2" :items="[
  { title: 'User Guide', description: 'Walkthrough of all 34 screens, controls, and safety boundaries.', link: '/user-guide', badge: 'Start' },
  { title: 'Add Your First Job', description: 'Enqueue jobs with RepeatOptions, backoff.maxDelay, dedup, or NDJSON bulk import.', link: '/guide/add-job' },
  { title: 'Deploy to Production', description: 'Docker, Kubernetes, PM2, systemd, reverse proxies, and cloud platforms.', link: '/deploy/' },
  { title: 'Multi-Broker Fleet', description: 'Monitor and operate multiple Bunqueue brokers sharing PostgreSQL.', link: '/guide/fleet' }
]" />
