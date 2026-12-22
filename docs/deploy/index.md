---
title: Deployment
description: Choose how to run bunqueue dashboard in production, from the all-in-one server to Docker, Kubernetes, or a static build.
---

# Deployment

Pick the option that matches where Bunqueue runs and what you need from the dashboard.

## Pick a setup

| You want | Use | Guide |
| --- | --- | --- |
| Everything on one host, including start and stop of Bunqueue | All-in-one server | [PM2 & All-in-One](/deploy/pm2) |
| A container next to an existing Bunqueue | Docker image | [Docker](/deploy/docker) |
| Replicas behind an Ingress | Docker image with the Helm chart | [Kubernetes](/deploy/kubernetes) |
| A static site on a CDN | Static build (`dist/`) | [Hosting Platforms](/deploy/platforms) |

<CopyCommand command="curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh && bunqueue-dashboard --open" label="Copy native install command" />

## What each option includes

| Capability | All-in-one server | Docker image | Static build |
| --- | --- | --- | --- |
| Same-origin `/api` proxy (no CORS) | Yes | With `BUNQUEUE_URL` | No |
| [Control agent](/agent): Server Control, SQLite, SDK actions | Yes | No | No |
| Read-only mode and server-managed brokers | Yes | Yes | No |
| Audit log | Audit log page and file | Container logs | No |
| Failed-token lockout | Yes | No | No |
| Scaling | One host, next to Bunqueue | Any number of replicas | CDN |

The all-in-one server runs as a native binary, with `bunx bunqueue-dashboard`, under PM2, or under systemd.

## Connect the dashboard to Bunqueue

The dashboard picks its Bunqueue URL in this order:

1. The node selected in [Settings](/guide/settings), saved per profile in the browser. It always wins.
2. `VITE_BUNQUEUE_URL`, when the build set it.
3. `/api` (or `<BASE_PATH>/api`), which expects a same-origin proxy.

| Strategy | Setup | Trade-off |
| --- | --- | --- |
| Same-origin proxy | Use the all-in-one server, or the Docker image with `BUNQUEUE_URL` | No CORS setup |
| Direct | Set `VITE_BUNQUEUE_URL`, or enter the broker URL in Settings | Bunqueue must list the dashboard origin in `CORS_ALLOW_ORIGIN` |

## Authentication

::: danger Never put secrets in `VITE_*` variables
Build-time `VITE_*` values are compiled into public JavaScript. Keep `AUTH_TOKENS`, `BUNQUEUE_TOKEN`, and `AGENT_TOKEN` out of them.
:::

| Deployment | How to protect it |
| --- | --- |
| Docker image or static build | Enable `AUTH_TOKENS` on Bunqueue and enter the token per session in [Settings](/guide/settings), or require authentication at your proxy or Ingress |
| All-in-one server, remote or proxied | Set `BUNQUEUE_TOKEN` for `/api/*` and `AGENT_TOKEN` for `/agent/*`. Without them, both answer `403`. |

`BUNQUEUE_TOKEN` is forwarded to Bunqueue in the `Authorization` header. When Bunqueue uses `AUTH_TOKENS`, include the same value there. The full Host, Origin, and token rules are in [PM2 & All-in-One](/deploy/pm2#remote-access) and [Control Agent](/agent).

## Attach to an external Bunqueue

By default the all-in-one server starts and stops its own Bunqueue. When systemd, Docker, or Kubernetes already runs Bunqueue, attach instead:

```bash
BUNQUEUE_TOKEN="$SERVER_TOKEN" bunqueue-dashboard --attach --url http://127.0.0.1:6790
```

`--attach` is the same as `BUNQUEUE_MANAGED=0`. In this mode:

- [Server Control](/guide/server) probes `BUNQUEUE_URL/health`, labels the broker **External**, and hides Start, Stop, Restart, and the launch configuration.
- The agent rejects lifecycle changes, configuration writes, and backup restore with `409`, because it cannot prove that an external broker is stopped.

## Serve under a sub-path

### All-in-one server

`BASE_PATH` moves the UI, its assets, the `/api/*` proxy, and the `/agent/*` bridge together:

```bash
BASE_PATH=/internal/queue bunx bunqueue-dashboard
```

Keep the prefix when you proxy to it. In Nginx, leave the trailing slash off `proxy_pass`:

```nginx
location /internal/queue/ {
  proxy_pass http://127.0.0.1:8080;
  proxy_set_header Host $http_host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

Requests outside the mount get `404`. Flow, Workflow, Queue, and Backup requests accept only the prefixed API path and still pass the local anti-SSRF check.

### Static build

Set the base path at build time, with a trailing slash:

```bash
bun install
VITE_BASE=/dashboard/ bun run build
```

The output is `dist/`. Your host must return `index.html` for unknown routes, or deep links and refreshes answer `404`.

## Related

- [Configuration](/configuration): every flag and variable.
- [Quickstart](/quickstart): run it locally first.
- [Audit & Read-only](/guide/audit): viewer deployments and server-managed brokers.
- [Known Issues](/known-issues): limits that are intentional.
