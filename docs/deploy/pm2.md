---
title: PM2 & All-in-One
description: Run the all-in-one bunqueue dashboard server under PM2 or systemd with same-origin /api proxy, loopback control agent, and remote token auth.
---

# PM2 & All-in-One

The all-in-one server (`scripts/serve.ts`) serves the SPA, proxies `/api/*` same-origin, and runs the loopback **[control agent](/agent)** on `127.0.0.1:6800` in a single process. Run it under PM2 or systemd on the Bunqueue host.

## Install

::: code-group

```bash [Native installer (macOS / Linux)]
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh
bunqueue-dashboard --open
```

```powershell [Native installer (Windows)]
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex
bunqueue-dashboard --open
```

```bash [npm (Bun)]
bunx bunqueue-dashboard --open
# or install globally:
bun add -g bunqueue-dashboard && bunqueue-dashboard
```

```bash [Build binary]
git clone https://github.com/egeominotti/bunqueue-dashboard.git
cd bunqueue-dashboard && bun install && bun run build:bin
```

```bash [From source]
bun install && bun run build && bun scripts/gen-embed.ts
bun run scripts/serve.ts
```

:::

Checksums (`SHA256SUMS`) and provenance attestations are attached to every release on [GitHub Releases](https://github.com/egeominotti/bunqueue-dashboard/releases). The native installer verifies `SHA256SUMS` automatically before installing and supports `--version <tag>`, `--dir <path>`, and `--uninstall`.

## CLI flags and environment variables

CLI flags override environment variables: `-p/--port`, `--host`, `-u/--url`, `--agent-port`, `--base-path`, `--attach` (`BUNQUEUE_MANAGED=0`), `-o/--open`, `-v/--version`, and `-h/--help`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` / `BIND_ADDR` | `8080` / `127.0.0.1` | HTTP port and bind address (`0.0.0.0` for LAN) |
| `BUNQUEUE_URL` | `http://localhost:6790` | Upstream Bunqueue HTTP origin |
| `AGENT_PORT` | `6800` | Loopback control agent port (`127.0.0.1`) |
| `AGENT_TOKEN` | _unset_ | Bearer token for `/agent/*` (required remotely) |
| `BUNQUEUE_TOKEN` | _unset_ | Bearer token for `/api/*` (required remotely) |
| `AGENT_ALLOWED_ORIGINS` | loopback | Exact allowed browser origins (also allows their hosts) |
| `AGENT_ALLOWED_HOSTS` | loopback | Extra allowed `Host` headers (required with `0.0.0.0`) |
| `TRUST_PROXY` | _unset_ | Set `1` only when a proxy overwrites `X-Forwarded-Host` |
| `BASE_PATH` | `/` | Runtime sub-path mount (e.g. `/internal/queue`) |
| `BUNQUEUE_MANAGED` | `1` | Set `0` (or pass `--attach`) for attach-only external broker mode |
| `AGENT_CONFIG_PATH` | `.bunqueue-dashboard/config.json` | Saved config file (`0600`/`0700`, one path per agent) |
| `LOG_LEVEL` | `info` | Built-in NDJSON logger (`trace` `debug` `info` `warn` `error` `fatal`) |
| `LOG_FORMAT` | auto | Set `json` to force NDJSON logs even on an interactive TTY |
| `DASHBOARD_BROKERS` | _unset_ | Server-managed brokers `id=url,...` at `/brokers/<id>/*` ([details](/guide/audit#server-managed-brokers)) |
| `DASHBOARD_METRICS_TOKEN` | _unset_ | Bearer token for Prometheus metrics at `/-/metrics` (loopback only without it) |
| `DASHBOARD_AUTH_MAX_FAILURES` | `10` | Wrong tokens per address per minute before a `429` lockout (`0` turns it off) |

Use an absolute `AGENT_CONFIG_PATH` under PM2 or systemd and never share it across two agents. Setting `BUNQUEUE_MANAGED=0` hides process controls and rejects lifecycle edits and stopped-only backup restores with `409`.

## Remote, LAN, and reverse-proxy security

Any non-loopback `BIND_ADDR`, `TRUST_PROXY=1`, forwarding header, or non-loopback `Host`/`Origin` enables **remote policy**. Both bridges fail closed with `403` unless their separate tokens are set:

- `AGENT_TOKEN` gates every `/agent/*` read and write (`Authorization: Bearer` or `x-agent-token`).
- `BUNQUEUE_TOKEN` gates every `/api/*` call and is forwarded upstream (match it in Bunqueue `AUTH_TOKENS` if upstream auth is enabled).

Enter both tokens per session in **[Settings](/guide/settings)**. They stay in browser memory only. Ten wrong tokens from one address within a minute lock it out with `429` for five minutes.

### Health checks and metrics

`/-/healthz` answers `200` while the server runs and `/-/readyz` turns `503` once shutdown starts, so a load balancer can drain it. Both answer any `Host`, so probes can use the server's IP. `/-/metrics` serves Prometheus text (requests, upstream latency per broker, changes by result, token failures and lockouts) to loopback clients, or to anyone with `Authorization: Bearer <DASHBOARD_METRICS_TOKEN>` when that variable is set. All three live under `BASE_PATH`.

### Reverse proxy (recommended: preserve `Host`)

Preserve `Host` and list the public origin in `AGENT_ALLOWED_ORIGINS` (no `TRUST_PROXY` needed):

```nginx
location / {
  proxy_pass http://127.0.0.1:8080;
  proxy_set_header Host $http_host;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

If your proxy must rewrite `Host`, keep the rewritten `Host` on loopback or in `AGENT_ALLOWED_HOSTS`, overwrite `X-Forwarded-Host $http_host` (never pass client headers through), and set `TRUST_PROXY=1`.

### Direct LAN (`BIND_ADDR=0.0.0.0`)

Wildcard binds cannot infer LAN IPs or DNS aliases. Set both tokens plus every reachable origin in `AGENT_ALLOWED_ORIGINS` (otherwise every route returns `403 Host not allowed`).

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
