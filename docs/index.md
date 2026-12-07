---
title: "bunqueue dashboard: the web dashboard for Bunqueue"
description: "Open-source web dashboard for Bunqueue. Watch queues and jobs live, fix failed jobs, and start, stop, or configure the Bunqueue server from your browser."
layout: home
titleTemplate: false
---

<div class="bq-home">

<section class="bq-hero">

<div>

<h1 class="bq-hero-title">The web dashboard for Bunqueue</h1>

<p class="bq-hero-lead">Watch every queue and job live, find out why jobs failed, and run the Bunqueue server from one browser tab.</p>

</div>

<div>

<div class="bq-hero-cmd">
<CopyCommand command="bunx bunqueue-dashboard" />
</div>

<p class="bq-hero-ctas">
<a class="bq-btn bq-btn-primary" href="./quickstart">Read the quickstart</a>
<a class="bq-btn" href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer">Try the live demo</a>
</p>

<p class="bq-hero-note">Free and open source under the MIT License. No account and no telemetry.</p>

</div>

</section>

<ScreenGallery />

<section class="bq-section">

## What do you want to do?

<div class="bq-tasks">

- [Run it on my machine](./quickstart) Install it, connect it to Bunqueue, and open it in a few minutes.
- [Connect to a Bunqueue that already runs](./quickstart#_2-connect-it-to-bunqueue) Point the dashboard at Docker, Kubernetes, or systemd.
- [Deploy it for my team](./deploy/) Docker, Kubernetes with Helm, PM2, systemd, or a static host.
- [Learn what a screen does](./user-guide) One short guide for each screen of the dashboard.
- [Look up a flag or variable](./configuration) Every CLI flag and environment variable, with its default.
- [Fix an error message](./troubleshooting) Find the message you see, its cause, and the fix.
- [Give an AI agent the docs](./ai) `llms.txt`, a Markdown copy of every page, and the MCP server.
- [See what is turned off and why](./known-issues) Actions the dashboard keeps disabled until Bunqueue can make them safe.

</div>

</section>

<section class="bq-section bq-section-narrow">

## Install it your way

<p class="bq-lead">Every option serves the same dashboard on <code>http://127.0.0.1:8080</code>.</p>

::: code-group

```bash [macOS / Linux]
# Downloads the native binary and verifies SHA256SUMS. Needs no Bun.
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

```bash [Docker]
docker run --rm -p 127.0.0.1:8080:80 \
  -e BUNQUEUE_URL=http://host.docker.internal:6790 \
  ghcr.io/egeominotti/bunqueue-dashboard:latest
```

```bash [Kubernetes]
helm install bunqueue-dashboard oci://ghcr.io/egeominotti/charts/bunqueue-dashboard \
  --set bunqueue.url=http://bunqueue:6790
```

:::

</section>

<section class="bq-section">

## How it connects

<p class="bq-lead">One process serves the dashboard and talks to Bunqueue for you. Nothing else to install.</p>

<div class="bq-flow" role="group" aria-label="How the dashboard connects to Bunqueue">
<div class="bq-node"><b>Your browser</b><span>Opens the dashboard and keeps tokens in memory only.</span></div>
<div class="bq-wire"><span>HTTP</span></div>
<div class="bq-node is-main"><b>bunqueue-dashboard</b><code>127.0.0.1:8080</code><span>Serves the screens and forwards <code>/api/*</code> to Bunqueue.</span><span class="bq-node-sub">Its control agent on <code>127.0.0.1:6800</code> starts and stops Bunqueue, reads SQLite read-only, and runs backups.</span></div>
<div class="bq-wire"><span>/api</span></div>
<div class="bq-node"><b>Bunqueue</b><code>:6790</code><span>Your queue server. It can run anywhere the dashboard can reach.</span></div>
</div>

Bunqueue already runs in Docker, Kubernetes, or systemd? Start the dashboard with `--attach` and it only connects. See [Architecture](./architecture) for the full picture.

</section>

<section class="bq-section">

## Questions

<div class="bq-faq">

<div>

### Does it change my Bunqueue server or database?

Only when you ask it to. Screens call the public Bunqueue HTTP API on `:6790`. The SQLite inspector opens a read-only connection and accepts read-only queries.

</div>

<div>

### Is it safe to expose on a network?

By default it listens on `127.0.0.1` and rejects unknown hosts and origins. Remote access answers `403` until you set `AGENT_TOKEN` and `BUNQUEUE_TOKEN`. See [Remote access](./deploy/pm2#remote-access).

</div>

<div>

### Where are my tokens stored?

In browser memory only. Server tokens, agent tokens, and S3 credentials are never written to `localStorage`, and must never go into `VITE_*` build variables.

</div>

<div>

### Why are DLQ retry, cancel, and purge disabled?

Bunqueue cannot yet check a job's state or dependents in the same step as these actions. A retry or delete could hit a recreated job or break a parent flow, so they stay off. [Known Issues](./known-issues) lists each one.

</div>

<div>

### Can it watch a Bunqueue that Docker, Kubernetes, or systemd runs?

Yes. Start it with `--attach --url http://127.0.0.1:6790`, or run the [Docker image](./deploy/docker). The start and stop buttons are hidden in both cases.

</div>

<div>

### Does it work with several brokers?

Yes. Add up to 32 nodes in [Settings](./guide/settings), or let the server proxy them with `DASHBOARD_BROKERS`, then open [Fleet](./guide/fleet).

</div>

<div>

### Does it send telemetry?

No. It contacts only the Bunqueue servers, S3 endpoints, and webhooks you configure.

</div>

<div>

### Can AI assistants read these docs?

Yes. Every page has a Markdown copy, and [`llms.txt`](./ai) indexes them all. The MCP server lets an agent operate Bunqueue directly.

</div>

</div>

</section>

</div>
