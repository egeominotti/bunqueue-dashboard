---
title: Quickstart
description: Install bunqueue dashboard with one command, Bunqueue included, connect your workers, and learn the shortcuts you need on day one.
---

# Quickstart

One command installs the dashboard, starts Bunqueue, and opens your browser. To look before you install, open the [live demo](https://egeominotti.github.io/bunqueue-dashboard/).

## 1. Run it

::: code-group

```bash [macOS / Linux]
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh
```

```powershell [Windows]
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex
```

```bash [Bun]
bunx bunqueue-dashboard --open
```

```bash [Docker Compose]
curl -fsSLO https://raw.githubusercontent.com/egeominotti/bunqueue-dashboard/main/docker-compose.yml
docker compose up -d
```

:::

The terminal shows what is running:

```text
  Open        http://127.0.0.1:8080/
  Bunqueue    running at http://localhost:6790
  Workers     127.0.0.1:6789
  Data        ~/.bunqueue-dashboard/bunqueue.db
```

- Bunqueue is included. The native program needs neither Bun nor Node.js.
- The installer verifies `SHA256SUMS` and adds the program to your `PATH`.
- `Ctrl+C` stops the dashboard and the Bunqueue it started. Your data stays.
- If port `8080` is busy, the server picks the next free port and prints the URL.

Next time run `bunqueue-dashboard --open`.

## 2. Connect your workers

Point them at the **Workers** address:

```ts
import { Worker } from 'bunqueue/client';

new Worker('emails', async (job) => send(job.data), {
  connection: { host: '127.0.0.1', port: 6789 },
});
```

If you already run Bunqueue, the dashboard uses it instead of starting another:

| Your Bunqueue | What to do |
| --- | --- |
| Same machine, default ports | Nothing. The dashboard finds it. |
| Another machine or port | `bunqueue-dashboard --url http://queue.internal:6790 --attach --open` |
| Asks for a token (`AUTH_TOKENS`) | Paste it in [Settings](/guide/settings). It stays in browser memory only. |
| Several brokers | Add one node per broker in [Settings](/guide/settings), up to 32 |

`--attach` tells the dashboard that Docker, Kubernetes, or systemd runs Bunqueue. It hides Start and Stop and rejects backup restore.

## 3. Look around

Press `⌘K` or `Ctrl+K` and type what you are looking for: a screen, a queue, a job id, or a node.

| Key | Action |
| --- | --- |
| `1` to `8` | Switch between the main views |
| `j` / `k`, then `Enter` | Move through a list and open the selected row |
| `/` | Focus the filter |
| `r` | Refresh now |

## Update, pin, or uninstall

| Goal | Command |
| --- | --- |
| Update | `bunqueue-dashboard update` |
| Pin a release | `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh \| sh -s -- --version <tag>` |
| Install without changing the shell profile | `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh \| sh -s -- --no-modify-path` |
| Uninstall, keeping your data | `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh \| sh -s -- --uninstall` |
| Install globally with Bun | `bun add -g bunqueue-dashboard` |
| Run from source | `git clone https://github.com/egeominotti/bunqueue-dashboard.git && cd bunqueue-dashboard && bun install && bun start` |

From source, `bun start` runs two processes and stops both on `Ctrl+C`: the dashboard on `http://localhost:5273` (Vite, with `/api/*` proxied to `:6790`) and the control agent on `http://127.0.0.1:6800`.

## Limits

::: warning Loopback only until you configure tokens
The dashboard and the Bunqueue it starts bind `127.0.0.1`. Any LAN or reverse-proxy access answers `403` until you set `AGENT_TOKEN`, `BUNQUEUE_TOKEN`, and `AGENT_ALLOWED_ORIGINS`. See [PM2 & All-in-One](/deploy/pm2#remote-access).
:::

## Next

<DocCards :columns="2" :items="[
  { title: 'Tour the screens', description: 'One short guide per dashboard screen.', link: '/user-guide', badge: 'Start' },
  { title: 'Add your first job', description: 'Enqueue a job with retries, delays, or a repeat schedule.', link: '/guide/add-job' },
  { title: 'Deploy', description: 'Docker, Kubernetes, PM2, systemd, and hosting platforms.', link: '/deploy/' },
  { title: 'Configuration', description: 'Every flag and environment variable.', link: '/configuration' }
]" />
