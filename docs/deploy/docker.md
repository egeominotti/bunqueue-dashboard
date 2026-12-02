---
title: Docker
description: Run bunqueue dashboard as a multi-arch Caddy container with gzip/zstd compression, wget health checks, and an optional /api proxy.
---

# Docker

The Docker image uses a multi-stage Bun + Caddy Alpine build (the pinned Bun Alpine builder image to Caddy Alpine) for `linux/amd64` and `linux/arm64`. Caddy serves the SPA on **port 80** with gzip/zstd, security headers, immutable `/assets/*` caching, and SPA fallback.

## Quick run

Images live at `ghcr.io/egeominotti/bunqueue-dashboard` (`:<version>` pinned, `:latest` stable, `:edge` main):

<CopyCommand command="docker run --rm -p 8080:80 ghcr.io/egeominotti/bunqueue-dashboard:latest" label="Copy Docker run command" />

Open `http://localhost:8080` and set your Bunqueue URL in **[Settings](/guide/settings)**.

## Docker Compose

```yaml
services:
  dashboard:
    image: ghcr.io/egeominotti/bunqueue-dashboard:latest
    ports: ["8080:80"]
    restart: unless-stopped
```

Start with `docker compose up -d`.

## Custom default server URL

`VITE_BUNQUEUE_URL` is a build argument (not a runtime env var). Operators can still override it at runtime in **[Settings](/guide/settings)**:

```bash
docker build --build-arg VITE_BUNQUEUE_URL=https://queue.example.com -t bunqueue-dashboard .
docker run --rm -p 8080:80 bunqueue-dashboard
```

## Same-origin API proxy

To avoid browser CORS, leave `VITE_BUNQUEUE_URL` unset (so the UI calls `/api/*`) and mount a custom `Caddyfile` at `/etc/caddy/Caddyfile:ro`:

```txt
:80 {
	root * /usr/share/caddy
	encode gzip zstd
	header {
		Content-Security-Policy "frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
		X-Frame-Options "DENY"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "no-referrer"
	}
	handle_path /api/* {
		reverse_proxy bunqueue:6790
	}
	handle /assets/* {
		@asset file
		@missing not file
		header @asset Cache-Control "public, max-age=31536000, immutable"
		header @missing Cache-Control "no-store"
		file_server
	}
	handle {
		header Cache-Control "no-cache"
		try_files {path} /index.html
		file_server
	}
}
```

Mount it alongside Bunqueue in Compose:

```yaml
services:
  dashboard:
    image: ghcr.io/egeominotti/bunqueue-dashboard:latest
    ports: ["8080:80"]
    volumes: ["./Caddyfile:/etc/caddy/Caddyfile:ro"]
    restart: unless-stopped
```

::: warning Protect a public `/api/*` proxy
Forwarding `/api/*` exposes Bunqueue's admin API. Enable `AUTH_TOKENS` on Bunqueue (entered per session in **[Settings](/guide/settings)**) or require authentication in front of Caddy. Never bake tokens into `VITE_*`.
:::

## Health check

The image probes `http://127.0.0.1/` every 30s with **`wget`** (not `curl`):

```docker
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1
```

::: info Static build only
This image has no control agent, so **[Server Control](/guide/server)** and local agent SDK bridges are unavailable. To manage the Bunqueue process directly, run the **[all-in-one server](/deploy/pm2)** on the broker host.
:::
