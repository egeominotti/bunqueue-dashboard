---
title: "Web dashboard for Bunqueue with queue control and server lifecycle"
description: "Open-source web UI for Bunqueue: queues, jobs, DLQ, cron, webhooks, flows, workflows, metrics, SQLite, S3 backups, and server lifecycle."
layout: home
---

<script setup>
import { withBase } from 'vitepress'
</script>

<div class="lp">

<section class="lp-hero">

<p class="lp-pill"><span class="lp-pill-dot" aria-hidden="true"></span>Open source · MIT · Built on Bun</p>

<h1 class="lp-h1">The web dashboard for<br><span class="lp-h1-accent">running Bunqueue</span></h1>

<p class="lp-sub">Watch queues and jobs live, fix failures, and run the Bunqueue server from one browser tab. One command to start.</p>

<p class="lp-ctas">
<a class="lp-btn lp-btn-primary" href="./quickstart">Get started →</a>
<a class="lp-btn" href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer">Live demo</a>
<a class="lp-btn" href="https://github.com/egeominotti/bunqueue-dashboard" target="_blank" rel="noreferrer">GitHub</a>
</p>

<div class="lp-cmd-wrap">
<CopyCommand command="bunx bunqueue-dashboard" />
</div>

<a class="lp-window" href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer" aria-label="Open the live demo of bunqueue dashboard">
<span class="lp-window-bar">
<span class="lp-dot"></span>
<span class="lp-dot"></span>
<span class="lp-dot"></span>
<span class="lp-window-url">egeominotti.github.io/bunqueue-dashboard</span>
<span class="lp-live"><span class="lp-live-dot" aria-hidden="true"></span>Live demo · click to try</span>
</span>

![bunqueue dashboard overview showing stat cards, queue health grid, and live activity feed](./screenshots/overview.png){.lp-window-shot}

</a>

</section>

<section class="lp-proof" aria-label="Project facts">
<span>MIT License</span>
<span>Native binaries for 5 platforms</span>
<span>Multi-arch Docker image</span>
<span>Helm chart</span>
<span>No telemetry</span>
<a href="./known-issues">Known limits →</a>
</section>

<section class="lp-section">

<p class="lp-chip">Start here</p>

## Find your way in one click {.lp-title}

<div class="lp-tiles">
<a href="./quickstart"><strong>Quickstart</strong><span>Install, connect to Bunqueue, first shortcuts</span></a>
<a href="./deploy/"><strong>Deploy</strong><span>Docker · Kubernetes · PM2 · systemd · static hosts</span></a>
<a href="./user-guide"><strong>User Guide</strong><span>One short guide per dashboard screen</span></a>
<a href="./configuration"><strong>Configuration</strong><span>Every flag and environment variable</span></a>
<a href="./troubleshooting"><strong>Troubleshooting</strong><span>Error message, cause, fix</span></a>
<a href="./api-mapping"><strong>API Mapping</strong><span>The Bunqueue endpoints behind each screen</span></a>
</div>

</section>

<section class="lp-section">

<p class="lp-chip">Install</p>

## Run it your way {.lp-title}

<p class="lp-lead">Every option serves the same dashboard on <code>http://127.0.0.1:8080</code>.</p>

::: code-group

```bash [Native binary]
# macOS / Linux. Verifies SHA256SUMS, needs no Bun.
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

<section class="lp-section">

<p class="lp-chip">Features</p>

## What you can do {.lp-title}

<div class="lp-cards">

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>
</span>

### Queues and jobs

Pause and resume queues, set rate and concurrency limits, add one job or 10,000, and inspect any job's payload, logs, and children.

<a class="lp-card-link" href="./guide/queues">Queues →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
</span>

### Flows and workflows

Explore parent and child job trees, create every `FlowProducer` shape, and follow workflow executions, signals, and compensation.

<a class="lp-card-link" href="./guide/flows">Job Flows →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
</span>

### Live monitoring

Throughput, backlog, and `p50`/`p95`/`p99` latency, a live event stream, metric history, alerts, and Prometheus exports.

<a class="lp-card-link" href="./guide/metrics">Metrics →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><line x1="6" y1="6.5" x2="6.01" y2="6.5"/><line x1="6" y1="17.5" x2="6.01" y2="17.5"/></svg>
</span>

### Server and fleet

Start, stop, and configure Bunqueue, tail its logs, reload TLS certificates, and watch several brokers or an Active-Active cluster together.

<a class="lp-card-link" href="./guide/server">Server Control →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
</span>

### Data and integrations

Query the SQLite database read-only, back up to S3, register signed webhooks, and connect AI clients through `bunqueue-mcp`.

<a class="lp-card-link" href="./guide/database">Database →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
</span>

### Built for teams

Read-only viewer mode, an audit log of every change, server-managed brokers, health probes, and tokens that never leave browser memory.

<a class="lp-card-link" href="./guide/audit">Audit &amp; Read-only →</a>

</article>

</div>

</section>

<section class="lp-section">

<p class="lp-chip">Tour</p>

## See it in 30 seconds {.lp-title}

<div class="lp-video-frame">
<video class="lp-video" :src="withBase('/tour.mp4')" autoplay muted loop playsinline preload="metadata" aria-label="Video tour of bunqueue dashboard covering overview, queues, jobs, DLQ, flows, and SQLite inspector"></video>
</div>

</section>

<section class="lp-section">

<p class="lp-chip">FAQ</p>

## Common questions {.lp-title}

<div class="lp-faq-list">

<details class="lp-faq-item" open>
<summary>Does it change my Bunqueue server or database?</summary>
<div class="lp-faq-body">
<p>Only when you ask it to. Screens call Bunqueue's public HTTP API (<code>:6790</code>). Flow, Workflow, Queue SDK, and S3 backup controls go through the local control agent. The SQLite inspector opens a read-only connection and accepts read-only queries.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Is it safe to expose on a network?</summary>
<div class="lp-faq-body">
<p>By default it binds <code>127.0.0.1</code> and rejects unknown <code>Host</code> and <code>Origin</code> headers. LAN or reverse-proxy access answers <code>403</code> until you set <code>AGENT_TOKEN</code> and <code>BUNQUEUE_TOKEN</code>. See <a href="./deploy/pm2">PM2 &amp; All-in-One</a>.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Where are my tokens stored?</summary>
<div class="lp-faq-body">
<p>In browser memory only. Server tokens, agent tokens, S3 credentials, and alert channel URLs are never written to <code>localStorage</code>, and must never go into <code>VITE_*</code> build variables.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Why are DLQ retry, cancel, and purge disabled?</summary>
<div class="lp-faq-body">
<p>Bunqueue's endpoints for those actions cannot yet check a job's generation, state, or dependents in one step. A retry or delete could hit a recreated job or break a parent flow, so the dashboard keeps them off. Each gap is listed in <a href="./known-issues">Known Issues</a>.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Can I use it with a Bunqueue that Docker, Kubernetes, or systemd runs?</summary>
<div class="lp-faq-body">
<p>Yes. Start it with <code>--attach --url http://127.0.0.1:6790</code>, or deploy the <a href="./deploy/docker">Docker image</a>. Process controls are hidden in both cases.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Does it work with several brokers?</summary>
<div class="lp-faq-body">
<p>Yes. Add up to 32 nodes in <a href="./guide/settings">Settings</a>, or let the server proxy them with <code>DASHBOARD_BROKERS</code>, then open <a href="./guide/fleet">Fleet</a>.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Does it send telemetry?</summary>
<div class="lp-faq-body">
<p>No. It contacts only the Bunqueue servers, S3 endpoints, and webhooks you configure.</p>
</div>
</details>

</div>

</section>

<section class="lp-final">

## Start in one command

<div class="lp-cmd-wrap">
<CopyCommand command="bunx bunqueue-dashboard" />
</div>

<p class="lp-ctas">
<a class="lp-btn lp-btn-primary" href="./quickstart">Quickstart →</a>
<a class="lp-btn" href="./user-guide">User Guide</a>
<a class="lp-btn" href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer">Live demo</a>
</p>

</section>

</div>
