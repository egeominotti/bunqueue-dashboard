---
title: Docker
description: Run bunqueue dashboard as a container with a same-origin /api proxy, read-only mode, managed brokers, probes, and a non-root setup.
---

# Docker

Run the dashboard as a container next to a Bunqueue you already operate, or start both with Docker Compose.

The image is `ghcr.io/egeominotti/bunqueue-dashboard` for `linux/amd64` and `linux/arm64`. Tags: `:latest` (stable), `:<version>` (pinned), `:edge` (`main`).

## Before you start

- Docker, and a Bunqueue HTTP API the container can reach.
- The image has no [control agent](/agent). For Server Control, use the [all-in-one server](/deploy/pm2).

## Steps

Pick one.

::: code-group

```bash [Next to an existing Bunqueue]
docker run --rm -p 127.0.0.1:8080:80 \
  -e BUNQUEUE_URL=http://host.docker.internal:6790 \
  ghcr.io/egeominotti/bunqueue-dashboard:latest
```

```bash [Bunqueue + dashboard (Compose)]
curl -fsSLO https://raw.githubusercontent.com/egeominotti/bunqueue-dashboard/main/docker-compose.yml
docker compose up -d
```

```bash [Static only, no proxy]
docker run --rm -p 127.0.0.1:8080:80 ghcr.io/egeominotti/bunqueue-dashboard:latest
```

:::

- With `BUNQUEUE_URL`, the container proxies `/api/*` to Bunqueue on the same origin, so you need no CORS setup.
- If an ingress in front of the container rewrites `Host`, Bunqueue refuses every change with `403`. Keep the original `Host`, or add the public dashboard origin to `CORS_ALLOW_ORIGIN` on Bunqueue.
- Without it, the container serves the static dashboard and you enter each broker URL in [Settings](/guide/settings).
- On Linux, add `--add-host=host.docker.internal:host-gateway` to reach a Bunqueue on the host.

## Check that it works

```bash
curl http://127.0.0.1:8080/-/healthz   # ok
```

Then open `http://127.0.0.1:8080`. The Overview shows your queues when the proxy reaches Bunqueue.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `BUNQUEUE_URL` | unset | Bunqueue HTTP API to proxy at `/api/*` |
| `PORT` | `80` | Port the container listens on |
| `DASHBOARD_READ_ONLY` | `0` | `1` refuses every change with `403` |
| `DASHBOARD_BROKERS` | unset | Extra brokers, as `id=url,...`, proxied at `/brokers/<id>/*` |
| `DASHBOARD_ALLOW_DIRECT_BROKERS` | auto | `1` or `0` overrides restricted connections |
| `DASHBOARD_METRICS_TOKEN` | unset | Bearer token that turns on `/-/metrics` |

The entrypoint validates every value before it starts Caddy and exits with code `1` on anything it does not accept. A URL must be `http://host[:port]` or `https://host[:port]`: an IPv4 address, a DNS name, or a bracketed IPv6 address, with at most one trailing slash. Paths, whitespace, line breaks, braces, and out-of-range ports are rejected.

## Read-only viewer and audit

```bash
docker run --rm -p 127.0.0.1:8080:80 \
  -e BUNQUEUE_URL=http://host.docker.internal:6790 \
  -e DASHBOARD_READ_ONLY=1 \
  ghcr.io/egeominotti/bunqueue-dashboard:latest
```

The proxy answers every `POST`, `PUT`, `PATCH`, and `DELETE` with `403`. The read-only `POST /jobs/:id/wait` still passes.

Every non-read request is written to stdout as one JSON line, with `Authorization` and `Cookie` redacted, so `docker logs` is the audit trail. See [Audit & Read-only](/guide/audit).

## Server-managed brokers

```bash
docker run --rm -p 127.0.0.1:8080:80 \
  -e BUNQUEUE_URL=http://bq-main:6790 \
  -e DASHBOARD_BROKERS=eu=http://bq-eu:6790,us=https://bq-us.example.com \
  ghcr.io/egeominotti/bunqueue-dashboard:latest
```

Each broker gets a proxy at `/brokers/<id>/*`, behind the same read-only rule and audit log as `/api/*`. The dashboard lists them as server-managed fleet nodes. `DASHBOARD_BROKERS` needs `BUNQUEUE_URL`.

With managed brokers or read-only mode, the page's Content-Security-Policy adds `connect-src 'self'`, so the browser reaches Bunqueue only through the container. `DASHBOARD_ALLOW_DIRECT_BROKERS` overrides that default.

## Probes and metrics

| Path | Answer |
| --- | --- |
| `/-/healthz` | `200 ok` while Caddy serves requests (liveness) |
| `/-/readyz` | `200 ready` (readiness) |
| `/-/metrics` | Caddy's Prometheus metrics with `Authorization: Bearer <DASHBOARD_METRICS_TOKEN>`. `401` without the header, `404` when no token is set. |

`DASHBOARD_METRICS_TOKEN` takes 16 to 256 characters from `A-Z a-z 0-9 . _ ~ + / = -`.

The image health check calls `/-/healthz` every 30 seconds with `wget`, not `curl`:

```docker
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-80}/-/healthz" >/dev/null 2>&1 || exit 1
```

## Run as non-root

The container listens on `:80` as root by default. Set `PORT` to run it as any user, with every capability dropped and a read-only filesystem:

<CopyCommand command="docker run --rm --read-only --user 65532:65532 --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1:8080:8080 -e PORT=8080 -e BUNQUEUE_URL=http://host.docker.internal:6790 ghcr.io/egeominotti/bunqueue-dashboard:latest" label="Copy non-root Docker command" />

The entrypoint writes no files at runtime. It switches between two Caddyfiles validated at build time (`/etc/caddy/Caddyfile` and `/etc/caddy/Caddyfile.proxy`), so `--read-only` needs no extra mounts.

## Customize the image

| Goal | How |
| --- | --- |
| Bake in a default broker URL | `docker build --build-arg VITE_BUNQUEUE_URL=https://queue.example.com -t bunqueue-dashboard .` Operators can still change it in Settings. |
| Use your own Caddy config | Leave `BUNQUEUE_URL` unset and mount your file at `/etc/caddy/Caddyfile:ro` for custom headers, TLS, or extra routes |

::: details What the image contains
A multi-stage Bun and Caddy Alpine build. Caddy serves the dashboard with gzip and zstd compression, security headers, immutable caching for `/assets/*`, a fallback to `index.html` for client routes, `admin off`, and `auto_https off`. The `/api/*` proxy flushes Server-Sent Events, forwards the upstream `Host`, and strips cookies.

The root `docker-compose.yml` starts Bunqueue with a persistent SQLite volume and the dashboard on `127.0.0.1:8080` with `read_only: true`. Change the published ports with `DASHBOARD_PORT`, `BUNQUEUE_HTTP_PORT`, and `BUNQUEUE_TCP_PORT`, and set Bunqueue's tokens with `BUNQUEUE_AUTH_TOKENS`.
:::

## Limits

::: warning Protect a public `/api` proxy
The proxy exposes Bunqueue's admin API. Enable `AUTH_TOKENS` on Bunqueue, or require authentication in front of the container.
:::

- **No control agent.** [Server Control](/guide/server), the SQLite reader, and SDK-backed Flow and Workflow actions are unavailable.
- **No failed-token lockout.** Rate-limit failed requests at your proxy or Ingress.
- **Audit is log-based.** The Audit log page needs the all-in-one server. Here the record is the container's stdout.

## Related

- [Kubernetes](/deploy/kubernetes): the same image with the Helm chart.
- [Configuration](/configuration#docker-image): every variable of the image.
- [Audit & Read-only](/guide/audit): viewer deployments and managed brokers in depth.
- [PM2 & All-in-One](/deploy/pm2): when you need the control agent.
