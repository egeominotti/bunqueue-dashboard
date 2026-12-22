---
title: PM2 & All-in-One
description: Run the all-in-one bunqueue dashboard server as a service under PM2 or systemd, and open it safely to a LAN or a reverse proxy.
---

# PM2 & All-in-One

Run one process on the Bunqueue host that serves the dashboard, proxies `/api/*` on the same origin, and runs the [control agent](/agent) on `127.0.0.1:6800`.

## Before you start

- A host that runs, or will run, Bunqueue.
- [Bun](https://bun.sh) only if you run the package instead of the native program. Bunqueue is included in both.

## Steps

1. Install the server.

   ::: code-group

   ```bash [macOS / Linux]
   curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh
   ```

   ```powershell [Windows]
   irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex
   ```

   ```bash [Bun]
   bun add -g bunqueue-dashboard
   ```

   ```bash [From source]
   git clone https://github.com/egeominotti/bunqueue-dashboard.git
   cd bunqueue-dashboard && bun install && bun run build:bin
   ```

   :::

2. Start it once by hand.

   ```bash
   bunqueue-dashboard --open
   ```

3. Run it as a service with [PM2](#run-under-pm2) or [systemd](#run-under-systemd).

The native installer verifies `SHA256SUMS` before it installs and supports `--version <tag>`, `--dir <path>`, `--no-modify-path`, `--no-start`, and `--uninstall`. A service does not start Bunqueue by itself: add `--start`, or start it from [Server Control](/guide/server). Checksums and provenance attestations are attached to every release on [GitHub Releases](https://github.com/egeominotti/bunqueue-dashboard/releases).

To run a source checkout without building a binary: `bun install && bun run build && bun scripts/gen-embed.ts`, then `bun run scripts/serve.ts`.

## Check that it works

```bash
curl http://127.0.0.1:8080/-/healthz   # ok
```

## Configuration

The settings most services need. The complete list is in [Configuration](/configuration).

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT`, `BIND_ADDR` | `8080`, `127.0.0.1` | Port and address to listen on |
| `BUNQUEUE_URL` | `http://localhost:6790` | Bunqueue HTTP API, proxied at `/api/*` |
| `BUNQUEUE_MANAGED` | `1` | `0` (or `--attach`) when something else runs Bunqueue |
| `AGENT_CONFIG_PATH` | `~/.bunqueue-dashboard/config.json` | Saved launch configuration. Use an absolute path under PM2 or systemd, one per agent. |
| `AGENT_TOKEN`, `BUNQUEUE_TOKEN` | unset | Required for any access that is not loopback |
| `AGENT_ALLOWED_ORIGINS` | loopback | Origins people use to open the dashboard |
| `LOG_FORMAT` | auto | `json` forces NDJSON logs |

With `BUNQUEUE_MANAGED=0`, the dashboard hides process controls and rejects lifecycle changes and backup restore with `409`.

## Run under PM2

Save `ecosystem.config.cjs`:

```js
module.exports = {
  apps: [{
    name: 'bunqueue-dashboard',
    script: './bunqueue-dashboard', // or 'bunqueue-dashboard' with interpreter: 'bun'
    env: {
      PORT: 8080,
      BUNQUEUE_URL: 'http://localhost:6790',
      AGENT_CONFIG_PATH: '/var/lib/bunqueue-dashboard/config.json',
      AGENT_TOKEN: 'replace-with-agent-token',
      BUNQUEUE_TOKEN: 'replace-with-api-token',
      AGENT_ALLOWED_ORIGINS: 'https://dashboard.example.com',
    },
  }],
};
```

```bash
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup
```

## Run under systemd

Save `/etc/systemd/system/bunqueue-dashboard.service`:

```ini
[Unit]
Description=bunqueue dashboard
After=network-online.target

[Service]
ExecStart=/opt/bunqueue-dashboard/bunqueue-dashboard
Environment=PORT=8080
Environment=BUNQUEUE_URL=http://localhost:6790
Environment=AGENT_CONFIG_PATH=/var/lib/bunqueue-dashboard/config.json
Environment=AGENT_TOKEN=replace-with-agent-token
Environment=BUNQUEUE_TOKEN=replace-with-api-token
Environment=AGENT_ALLOWED_ORIGINS=https://dashboard.example.com
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now bunqueue-dashboard
```

## Remote access

Loopback access needs no configuration. The server switches to its remote policy when any of these is true: `BIND_ADDR` is not loopback, `TRUST_PROXY=1`, a forwarding header is present, or the `Host` or `Origin` is not loopback. Under that policy both bridges answer `403` until their tokens are set.

| Token | Protects | Sent as |
| --- | --- | --- |
| `AGENT_TOKEN` | Every `/agent/*` read and write | `Authorization: Bearer`, or `x-agent-token` |
| `BUNQUEUE_TOKEN` | Every `/api/*` and `/brokers/*` call | `Authorization: Bearer`. Forwarded to Bunqueue, so match it in `AUTH_TOKENS` when Bunqueue uses them. |

Generate each with `openssl rand -hex 32`, then enter both in [Settings](/guide/settings) once per browser session. They stay in browser memory only.

### Behind a reverse proxy

Keep the original `Host` header and list the public origin in `AGENT_ALLOWED_ORIGINS`. You do not need `TRUST_PROXY`.

```nginx
location / {
  proxy_pass http://127.0.0.1:8080;
  proxy_set_header Host $http_host;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

If your proxy must rewrite `Host`: keep the rewritten `Host` on loopback or list it in `AGENT_ALLOWED_HOSTS`, overwrite `X-Forwarded-Host` with `$http_host`, and set `TRUST_PROXY=1`. Never pass a client's own forwarding headers through.

### Directly on a LAN

Bind every interface with `--host 0.0.0.0` (`BIND_ADDR=0.0.0.0`). A wildcard bind cannot guess LAN addresses or DNS names, so list every origin people will type in `AGENT_ALLOWED_ORIGINS`, such as `http://192.168.1.20:8080`. Any other origin gets `403 Host not allowed`.

## Health checks and metrics

| Path | Answer |
| --- | --- |
| `/-/healthz` | `200` while the server runs |
| `/-/readyz` | `200`, then `503` once shutdown starts, so a load balancer can drain it |
| `/-/metrics` | Prometheus text: requests, upstream latency per broker, changes by result, token failures and lockouts |

Probes answer any `Host`, so a health checker can use the server's IP. Metrics answer loopback clients, or anyone who sends `Authorization: Bearer <DASHBOARD_METRICS_TOKEN>` when that variable is set. All three paths sit under `BASE_PATH`.

## Limits

::: warning Do not expose the server without tokens and TLS
The dashboard can pause queues, edit jobs, and stop Bunqueue. Put it behind TLS and set both tokens before anyone outside the host can reach it.
:::

- **Wrong tokens lock out.** Ten wrong tokens from one address within a minute answer `429` for five minutes. Tune it with `DASHBOARD_AUTH_MAX_FAILURES` and `DASHBOARD_AUTH_LOCKOUT_SECONDS`.
- **One host.** The control agent manages a local process and database. Do not run several replicas of this server.

## Related

- [Configuration](/configuration): every flag and variable.
- [Control Agent](/agent): what the agent does and its security model.
- [Audit & Read-only](/guide/audit): viewer mode, the audit log, and managed brokers.
- [Troubleshooting](/troubleshooting): what each `403`, `401`, and `429` means.
