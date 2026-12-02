---
title: Quickstart
description: Start bunqueue dashboard in one command, connect to an existing Bunqueue broker, or run one locally through the control agent.
---

# Quickstart

Start **bunqueue dashboard** locally in under a minute. To explore the UI before installing anything, open the [live demo](https://egeominotti.github.io/bunqueue-dashboard/) in your browser.

## Prerequisites

You need **[Bun](https://bun.sh)** (version pinned in `.bun-version`), or one of the prebuilt [standalone binaries](https://github.com/egeominotti/bunqueue-dashboard/releases/latest) that run without Bun installed.

You also need a **Bunqueue** server, or you can let the built-in control agent launch one for you in Step 2.

## 1. Start the dashboard

### With `bunx` (recommended)

<CopyCommand command="bunx bunqueue-dashboard" />

Open **`http://127.0.0.1:8080`**. That single process serves the web UI, proxies `/api/*` to your Bunqueue server (`BUNQUEUE_URL`, default `http://localhost:6790`), and runs the local [control agent](/agent) on `127.0.0.1:6800` for process lifecycle, SDK operations, S3 backups, and read-only SQLite inspection.

To install it globally instead of running through `bunx`:

```bash
bun add -g bunqueue-dashboard
bunqueue-dashboard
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

Open **[Server Control](/guide/server)** (`/server`), check the launch command (default `bunx bunqueue start`, using the pinned Bunqueue version in `package.json`), and press **Start**. Process output streams live below the config form.

### Connect to existing servers

Open **[Settings](/guide/settings)** (`/settings`) and add a profile for each Bunqueue API and paired control agent (up to 32 profiles). Tokens stay in browser memory only.

### Attach to an external broker (Docker, Kubernetes, systemd)

Run with `BUNQUEUE_MANAGED=0` so process controls are hidden and stopped-only backup restores are rejected:

```bash
BUNQUEUE_MANAGED=0 BUNQUEUE_URL=http://127.0.0.1:6790 bunx bunqueue-dashboard
```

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
