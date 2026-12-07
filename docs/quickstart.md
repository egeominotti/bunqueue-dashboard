---
title: Quickstart
description: Install bunqueue dashboard with one command, connect it to Bunqueue, and learn the shortcuts you need on day one.
---

# Quickstart

From nothing to a working dashboard in three steps. To look before you install, open the [live demo](https://egeominotti.github.io/bunqueue-dashboard/): it runs in your browser.

## 1. Run it

Pick one. Each serves the dashboard on `http://127.0.0.1:8080`.

::: code-group

```bash [macOS / Linux]
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh
bunqueue-dashboard --open
```

```powershell [Windows]
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex
bunqueue-dashboard --open
```

```bash [Bun]
bunx bunqueue-dashboard --open
```

```bash [Docker Compose]
curl -fsSLO https://raw.githubusercontent.com/egeominotti/bunqueue-dashboard/main/docker-compose.yml
docker compose up -d
```

:::

- The native installer needs no Bun. It downloads the binary for your platform from GitHub Releases, verifies `SHA256SUMS`, and installs it.
- Docker Compose starts Bunqueue and the dashboard together, already connected.
- If port `8080` is busy, the server picks the next free port and prints the URL.

## 2. Connect it to Bunqueue

| Your situation | What to do |
| --- | --- |
| Bunqueue is already running | `bunqueue-dashboard --attach --url http://127.0.0.1:6790 --open` |
| You have no Bunqueue yet | Open [Server Control](/guide/server) and press **Start**. It runs `bunx bunqueue start`, so it needs [Bun](https://bun.sh). |
| Bunqueue asks for a token (`AUTH_TOKENS`) | Paste it in [Settings](/guide/settings). It stays in browser memory only. |
| You have several brokers | Add one node per broker in [Settings](/guide/settings), up to 32 |

`--attach` tells the dashboard that Docker, Kubernetes, or systemd runs Bunqueue. It hides Start and Stop and rejects backup restore.

## 3. Look around

Press `⌘K` or `Ctrl+K` and type what you are looking for: a screen, a queue, a job id, or a node.

| Key | Action |
| --- | --- |
| `1` to `8` | Switch between the main views |
| `j` / `k`, then `Enter` | Move through a list and open the selected row |
| `/` | Focus the filter |
| `r` | Refresh now |

## Other ways to install

| Goal | Command |
| --- | --- |
| Install globally with Bun | `bun add -g bunqueue-dashboard` |
| Pin a release | `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh \| sh -s -- --version <tag>` |
| Uninstall | `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh \| sh -s -- --uninstall` |
| Run from source | `git clone https://github.com/egeominotti/bunqueue-dashboard.git && cd bunqueue-dashboard && bun install && bun start` |

From source, `bun start` runs two processes and stops both on `Ctrl+C`: the dashboard on `http://localhost:5273` (Vite, with `/api/*` proxied to `:6790`) and the control agent on `http://127.0.0.1:6800`.

## Limits

::: warning Loopback only until you configure tokens
The server binds `127.0.0.1`. Any LAN or reverse-proxy access answers `403` until you set `AGENT_TOKEN`, `BUNQUEUE_TOKEN`, and `AGENT_ALLOWED_ORIGINS`. See [PM2 & All-in-One](/deploy/pm2#remote-access).
:::

## Next

<DocCards :columns="2" :items="[
  { title: 'Tour the screens', description: 'One short guide per dashboard screen.', link: '/user-guide', badge: 'Start' },
  { title: 'Add your first job', description: 'Enqueue a job with retries, delays, or a repeat schedule.', link: '/guide/add-job' },
  { title: 'Deploy', description: 'Docker, Kubernetes, PM2, systemd, and hosting platforms.', link: '/deploy/' },
  { title: 'Configuration', description: 'Every flag and environment variable.', link: '/configuration' }
]" />
