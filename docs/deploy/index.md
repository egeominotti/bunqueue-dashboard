---
title: Deployment
description: Choose between the static SPA and the all-in-one server to deploy bunqueue dashboard on Docker, Kubernetes, PM2, systemd, or managed hosting platforms.
---

# Deployment

bunqueue dashboard compiles to a static single-page app for Bunqueue. Pick a deployment mode based on whether you only need a web UI for an existing broker or also want a same-origin `/api` proxy and local process control.

## Two deployment modes

| Capability | Static SPA (`dist/`) | All-in-one server (`scripts/serve.ts`) |
| --- | --- | --- |
| Delivery | Docker (Caddy), Kubernetes, Vercel, Netlify, Cloudflare Pages, GitHub Pages, Render, Cloud Run | `bunx bunqueue-dashboard`, 5-platform standalone binary, PM2, or systemd |
| API wiring | Direct to Bunqueue (CORS) or via your front proxy (`/api/*`) | Built-in same-origin `/api/*` proxy (no CORS) |
| Control agent | None (no process lifecycle or local SDK bridges) | Loopback agent (`127.0.0.1:6800`) bridged at `/agent/*` |
| Scaling model | Stateless, multi-replica, CDN-friendly | Single host alongside Bunqueue |

<CopyCommand command="curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh && bunqueue-dashboard --open" label="Copy native install command" />

::: tip Which mode to pick
Use the **Static SPA** to observe and drive an existing Bunqueue broker behind your own proxy or CDN. Use the **All-in-one server** on a VM when you also want **[Server Control](/guide/server)** (start, stop, restart, live logs), local [control agent](/agent) bridges, or a built-in `/api/*` proxy without CORS.
:::

## Pick your target

<DocCards
  :items="[
    {
      title: 'Docker & Compose',
      badge: 'Static',
      description: 'Multi-arch Caddy image on port 80 with gzip/zstd, wget health checks, and an optional same-origin /api proxy.',
      link: '/deploy/docker'
    },
    {
      title: 'Kubernetes',
      badge: 'Static',
      description: 'Stateless Deployment, Service, and TLS Ingress manifests with readiness/liveness probes and HPA scaling.',
      link: '/deploy/kubernetes'
    },
    {
      title: 'PM2 & All-in-One',
      badge: 'All-in-One',
      description: 'Single-process SPA, /api proxy, and control agent via npm, standalone binary, or source under PM2 or systemd.',
      link: '/deploy/pm2'
    },
    {
      title: 'Hosting Platforms',
      badge: 'Managed',
      description: 'Copy-paste configs for Vercel, Netlify, Cloudflare Pages, GitHub Pages, Render, Fly.io, Railway, and Cloud Run.',
      link: '/deploy/platforms'
    }
  ]"
  :columns="2"
/>

## Base URL resolution

Every API request targets a base URL resolved in this order:

1. `VITE_BUNQUEUE_URL` baked in at build time (for example `https://queue.example.com`).
2. `/api` fallback (or `${BASE_PATH}/api` in the all-in-one server), expecting a same-origin proxy.
3. The runtime override in **[Settings](/guide/settings)**, saved per profile in browser storage, which always wins.

| Strategy | Setup | Trade-off |
| --- | --- | --- |
| Direct (cross-origin) | Set `VITE_BUNQUEUE_URL` or enter the broker URL in Settings | No proxy config. Bunqueue must allow the dashboard origin via CORS. |
| Same-origin proxy | Leave `VITE_BUNQUEUE_URL` unset and proxy `/api/*` to Bunqueue | No CORS. Built into the [all-in-one server](/deploy/pm2) and [Docker (`-e BUNQUEUE_URL=...`)](/deploy/docker#quick-run-with-runtime-api-proxy). |

## Authentication

::: danger Never put secrets in `VITE_*` variables
Build-time `VITE_*` values are compiled into public JavaScript bundles. Never place `AUTH_TOKENS`, `BUNQUEUE_TOKEN`, or `AGENT_TOKEN` in any `VITE_*` environment variable.
:::

For static deployments, enable `AUTH_TOKENS` on Bunqueue and enter the bearer token per browser session in **[Settings](/guide/settings)** (held in memory only), or enforce authentication at your reverse proxy or Ingress.

For a remote or reverse-proxied all-in-one server, both bridges fail closed with HTTP `403` until separate credentials are set:

- `BUNQUEUE_TOKEN` is required on every `/api/*` request. Because `Authorization` is forwarded upstream, include this value in Bunqueue's `AUTH_TOKENS` when upstream auth is enabled.
- `AGENT_TOKEN` is required on every `/agent/*` read and write. See [PM2 & All-in-One](/deploy/pm2#remote-lan-and-reverse-proxy-security) and [Control Agent](/agent) for the full Host, Origin, and token rules.

## Attach-only external mode

By default, the all-in-one server manages a Bunqueue child process. When systemd, Docker, or Kubernetes already owns Bunqueue, run the all-in-one server in attach-only mode (`--attach` or `BUNQUEUE_MANAGED=0`):

```bash
BUNQUEUE_TOKEN="$SERVER_TOKEN" \
bunqueue-dashboard --attach --url http://127.0.0.1:6790
```

In this mode, **[Server Control](/guide/server)** probes `BUNQUEUE_URL/health`, labels the broker **External**, and hides Start, Stop, Restart, and launch-config controls.

The agent also rejects lifecycle mutations, config writes, and stopped-only backup restore with HTTP `409`, because an external broker's stopped state cannot be proven locally.

## Sub-path mounting

Mount the dashboard below a URL prefix at runtime (all-in-one) or at build time (static SPA).

### All-in-one server (runtime `BASE_PATH`)

`BASE_PATH` moves the SPA router, embedded assets, `/api/*` proxy, and `/agent/*` bridge together:

```bash
BASE_PATH=/internal/queue bunx bunqueue-dashboard
```

Preserve the prefix when forwarding from Nginx by omitting any trailing slash on `proxy_pass`:

```nginx
location /internal/queue/ {
  proxy_pass http://127.0.0.1:8080;
  proxy_set_header Host $http_host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

The server serves assets under `/internal/queue/assets/*`, proxies `/internal/queue/api/*` and `/internal/queue/agent/*`, and returns `404` for requests outside the mount. Target-pinned Flow, Workflow, Queue, and Backup requests accept only that exact prefixed API alias and still pass the local anti-SSRF check.

### Static SPA (build-time `VITE_BASE`)

Compile the static bundle with a trailing-slash base path:

```bash
bun install
VITE_BASE=/dashboard/ bun run build   # → dist/
```

Add `VITE_BUNQUEUE_URL=https://queue.example.com` if you also want to bake in a default direct broker origin. Every static host must return `index.html` for unknown SPA routes so deep links and page refreshes do not `404`.

## Related docs

- [Quickstart](/quickstart) for local setup and the one-command launch.
- [User Guide](/user-guide) for per-screen documentation.
- [Known Issues](/known-issues) for documented contract limits and fail-closed mutations.
