---
title: Docker
description: Run bunqueue dashboard as a multi-arch Caddy container with runtime BUNQUEUE_URL /api proxying, read-only rootfs support, and turnkey Docker Compose.
---

# Docker

The Docker image uses a multi-stage Bun + Caddy Alpine build for `linux/amd64` and `linux/arm64`. Caddy serves the SPA on **port 80** with gzip/zstd, security headers, immutable `/assets/*` caching, SPA fallback, `admin off`, and `auto_https off` (compatible with `--read-only` containers).

## Quick run with runtime `/api` proxy

Images live at `ghcr.io/egeominotti/bunqueue-dashboard` (`:<version>` pinned, `:latest` stable, `:edge` main). Pass `BUNQUEUE_URL` at runtime to enable the built-in same-origin `/api/*` reverse proxy (with SSE flushing, upstream `Host` forwarding, and cookie stripping) without mounting a custom `Caddyfile`:

<CopyCommand command="docker run --rm -p 127.0.0.1:8080:80 -e BUNQUEUE_URL=http://host.docker.internal:6790 ghcr.io/egeominotti/bunqueue-dashboard:latest" label="Copy Docker run command" />

Open `http://127.0.0.1:8080`.

To run as a static SPA with no built-in proxy (configuring broker URLs from **[Settings](/guide/settings)** instead), omit `BUNQUEUE_URL`:

```bash
docker run --rm -p 127.0.0.1:8080:80 ghcr.io/egeominotti/bunqueue-dashboard:latest
```

::: warning Protect a public `/api/*` proxy
Forwarding `/api/*` exposes Bunqueue's admin API. Enable `AUTH_TOKENS` on Bunqueue (entered per session in **[Settings](/guide/settings)**) or require authentication in front of Caddy. Never bake tokens into `VITE_*`.
:::

## Turnkey Docker Compose (Bunqueue + Dashboard)

The repository root includes a production-ready `docker-compose.yml` that starts Bunqueue with persistent SQLite storage and wires the dashboard on `127.0.0.1:8080` with `read_only: true`:

```yaml
services:
  bunqueue:
    image: ghcr.io/egeominotti/bunqueue:latest
    ports:
      - "127.0.0.1:${BUNQUEUE_TCP_PORT:-6789}:6789"
      - "127.0.0.1:${BUNQUEUE_HTTP_PORT:-6790}:6790"
    volumes:
      - bunqueue-data:/app/data
    environment:
      TCP_PORT: "6789"
      HTTP_PORT: "6790"
      DATA_PATH: /app/data/bunqueue.db
      NODE_ENV: production
      AUTH_TOKENS: ${BUNQUEUE_AUTH_TOKENS:-}
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:6790/healthz"]
      interval: 10s
      timeout: 3s
      retries: 5
      start_period: 5s

  dashboard:
    image: ghcr.io/egeominotti/bunqueue-dashboard:latest
    depends_on:
      bunqueue:
        condition: service_healthy
    ports:
      - "127.0.0.1:${DASHBOARD_PORT:-8080}:80"
    environment:
      BUNQUEUE_URL: http://bunqueue:6790
    read_only: true
    restart: unless-stopped

volumes:
  bunqueue-data:
```

Start the stack with `docker compose up -d`.

## Runtime `BUNQUEUE_URL` validation

The container entrypoint (`docker/entrypoint.sh`) validates `BUNQUEUE_URL` strictly before launching Caddy:

- Accepted format: `http://host[:port]` or `https://host[:port]` (IPv4, DNS hostname, or bracketed IPv6; optional single trailing slash).
- Rejected (fail-closed exit `1`): paths, whitespace, line breaks, braces, out-of-range ports, or non-HTTP schemes.
- Zero runtime file writes: the entrypoint switches between two build-validated immutable Caddyfiles (`/etc/caddy/Caddyfile` and `/etc/caddy/Caddyfile.proxy`), so `--read-only` works out of the box.

## Read-only viewer and audit

Set `DASHBOARD_READ_ONLY=1` next to `BUNQUEUE_URL` and the built-in proxy answers every `POST`, `PUT`, `PATCH`, and `DELETE` under `/api/*` with `403` (the read-only `POST /jobs/:id/wait` still passes). Invalid values stop the container at startup. Each non-read request is logged as one JSON line on stdout, with `Authorization` and `Cookie` redacted, so `docker logs` is the audit trail. See [Audit log and read-only mode](/guide/audit).

## Server-managed brokers

With `BUNQUEUE_URL` set, `DASHBOARD_BROKERS=eu=http://bq-eu:6790,us=https://bq-us.example.com` adds one proxy per broker at `/brokers/<id>/*`, behind the same read-only rule and JSON audit log as `/api/*`. The dashboard lists them as server-managed fleet nodes. The entrypoint validates every id and URL like `BUNQUEUE_URL` and refuses to start on anything else.

With managed brokers or read-only mode, the page's CSP adds `connect-src 'self'`, so the browser reaches Bunqueue only through the container. `DASHBOARD_ALLOW_DIRECT_BROKERS=1` (or `0`) overrides that default.

## Probes, metrics and non-root runs

| Path | Answer |
| --- | --- |
| `/-/healthz` | `200 ok` while Caddy serves requests (liveness) |
| `/-/readyz` | `200 ready` (readiness) |
| `/-/metrics` | Caddy's Prometheus metrics, only with `Authorization: Bearer <DASHBOARD_METRICS_TOKEN>`; `401` without it, `404` when no token is configured |

`DASHBOARD_METRICS_TOKEN` takes 16 to 256 characters from `A-Z a-z 0-9 . _ ~ + / = -`.

The container listens on `:80` as root by default. `PORT` moves it, so it can run as any user with every capability dropped:

<CopyCommand command="docker run --rm --read-only --user 65532:65532 --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1:8080:8080 -e PORT=8080 -e BUNQUEUE_URL=http://host.docker.internal:6790 ghcr.io/egeominotti/bunqueue-dashboard:latest" label="Copy non-root Docker command" />

## Custom default server URL (build-time)

If you prefer direct cross-origin requests without `/api/*` proxying, bake a default origin with `VITE_BUNQUEUE_URL` (operators can still override it at runtime in **[Settings](/guide/settings)**):

```bash
docker build --build-arg VITE_BUNQUEUE_URL=https://queue.example.com -t bunqueue-dashboard .
docker run --rm -p 127.0.0.1:8080:80 bunqueue-dashboard
```

## Custom Caddyfile (advanced)

Leave `BUNQUEUE_URL` unset and bind-mount your own config at `/etc/caddy/Caddyfile:ro` when you need custom headers, TLS termination, or extra proxy routes.

## Health check

The image probes `/-/healthz` on its listen port every 30s with **`wget`** (not `curl`):

```docker
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-80}/-/healthz" >/dev/null 2>&1 || exit 1
```

::: info Static build only
This image has no control agent, so **[Server Control](/guide/server)** and local agent SDK bridges are unavailable. To manage the Bunqueue process directly, run the **[all-in-one server](/deploy/pm2)** on the broker host.
:::
