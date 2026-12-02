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

<p class="lp-pill"><span class="lp-pill-dot" aria-hidden="true"></span>Open source · Bunqueue · Bun · MIT</p>

<h1 class="lp-h1">The web dashboard for<br><span class="lp-h1-accent">running Bunqueue</span></h1>

<p class="lp-sub">Manage queues, jobs, flows, workflows, live metrics, read-only SQLite, S3 backups, and the Bunqueue server process from one browser tab. Built on Bunqueue's public API with fail-closed safety checks.</p>

<p class="lp-ctas">
<a class="lp-btn lp-btn-primary" href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer">Try Live Demo →</a>
<a class="lp-btn" href="./quickstart">Quickstart</a>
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

![bunqueue dashboard overview showing stat cards, queue health grid, and live SSE activity feed](./screenshots/overview.png){.lp-window-shot}

</a>

</section>

<section class="lp-proof" aria-label="Project facts">
<span>MIT License</span>
<span>Built on Bun</span>
<span>5-Platform Binaries</span>
<span>Multi-Arch Docker</span>
<span>Zero Telemetry</span>
<a href="./known-issues">Known limits →</a>
</section>

<section class="lp-section">

<p class="lp-chip">Features</p>

## Everything you need to run Bunqueue {.lp-title}

<p class="lp-lead">Every screen talks to Bunqueue through its public HTTP API or pinned SDK behind a loopback control agent. Try every page in the <a href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer">live demo</a>.</p>

<div class="lp-cards">

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>
</span>

### Queues &amp; Priority Buckets

Pause or resume queues in one click. Check active per-queue workers, priority histograms, rate limits, concurrency, stall/DLQ settings, and Queue SDK group/dedup controls.

<a class="lp-card-link" href="./guide/queues">Queues &amp; Control →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
</span>

### Full Job Control

Add single jobs or 10,000-job batches with full `RepeatOptions` (`pattern` or `every`), `backoff.maxDelay`, `stallTimeout`, and `dedup`. Inspect payloads, logs, `progressMessage`, bounded Wait, and Clone.

<a class="lp-card-link" href="./guide/job-inspector">Job Inspector →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
</span>

### Job Flows &amp; Workflows

Inspect parent/child/dependency DAGs, create all five `FlowProducer` shapes, paginate dependencies, and manage durable Workflow executions, signals, and saga compensation.

<a class="lp-card-link" href="./guide/flows">Flows &amp; Workflows →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
</span>

### Live SSE &amp; Metrics

Stream job events over fetch-based SSE with bearer auth. Watch 60-second throughput and backlog charts with hover crosshairs, p50/p95/p99 latencies, 7-day history, and Prometheus configs.

<a class="lp-card-link" href="./guide/metrics">Metrics &amp; Logs →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><line x1="6" y1="6.5" x2="6.01" y2="6.5"/><line x1="6" y1="17.5" x2="6.01" y2="17.5"/></svg>
</span>

### Server Lifecycle &amp; Fleet

Start, stop, restart, edit launch env vars, tail live process logs, and trigger zero-downtime `SIGHUP` TLS certificate reloads. Monitor multi-broker PostgreSQL clusters from one Fleet view.

<a class="lp-card-link" href="./guide/server">Server Control →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
</span>

### SQLite, S3 Backups &amp; MCP

Browse SQLite tables and run `SELECT`-only queries in timeout-enforced workers, manage S3 snapshots and guarded restores, and set up `bunqueue-mcp` over stdio or Streamable HTTP.

<a class="lp-card-link" href="./guide/database">Database &amp; Backups →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
</span>

### Search, Failures &amp; DLQ

Search jobs across profiles with saved views, group failures by error signature, and inspect dead-letter attempts with CSV export. Unsafe retries stay disabled until atomic checks exist.

<a class="lp-card-link" href="./guide/native-operations">Native Operations →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
</span>

### Cron, Webhooks &amp; Benchmark

Schedule cron expressions or intervals with preset chips and next-runs preview, register HMAC-signed webhooks, and run isolated throughput benchmarks with live charts.

<a class="lp-card-link" href="./guide/cron">Cron &amp; Automation →</a>

</article>

<article class="lp-card">
<span class="lp-icon" aria-hidden="true">
<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
</span>

### Fail-Closed Safety &amp; `⌘K`

Every write checks job state and atomicity first. Tokens stay in browser memory only. Press `⌘K` anywhere to open a page, job ID, queue, global search, or broker profile.

<a class="lp-card-link" href="./known-issues">Safety Model →</a>

</article>

</div>

</section>

<section class="lp-section">

<p class="lp-chip">Tour</p>

## 30-second product tour {.lp-title}

<p class="lp-lead">Every view in this clip runs live in the <a href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer">browser demo</a> with seeded queues, jobs, flows, and SQLite data.</p>

<div class="lp-video-frame">
<video class="lp-video" :src="withBase('/tour.mp4')" autoplay muted loop playsinline preload="metadata" aria-label="Video tour of bunqueue dashboard covering overview, queues, jobs, DLQ, flows, and SQLite inspector"></video>
</div>

</section>

<section class="lp-section">

<p class="lp-chip">Guides</p>

## Browse by section {.lp-title}

<div class="lp-tiles">
<a href="./guide/queues"><strong>Queues &amp; Detail</strong><span>Pause/resume · workers · priority buckets · limits</span></a>
<a href="./guide/jobs"><strong>Jobs Explorer</strong><span>8 states · server pagination · promote · CSV</span></a>
<a href="./guide/add-job"><strong>Add &amp; Bulk Jobs</strong><span>RepeatOptions · backoff.maxDelay · dedup · NDJSON</span></a>
<a href="./guide/dlq"><strong>Dead Letter Queue</strong><span>Failure reasons · attempt history · CSV triage</span></a>
<a href="./guide/flows"><strong>Job Flows</strong><span>DAG viewer · 5 FlowProducer shapes · pagination</span></a>
<a href="./guide/workflows"><strong>Workflow Engine</strong><span>Executions · waiting signals · saga compensation</span></a>
<a href="./guide/cron"><strong>Cron Jobs</strong><span>Expressions or ms · timezone · priority · presets</span></a>
<a href="./guide/webhooks"><strong>Webhooks</strong><span>Event filters · HMAC signing · delivery stats</span></a>
<a href="./guide/metrics"><strong>Metrics &amp; History</strong><span>Hover crosshairs · latency percentiles · Prometheus</span></a>
<a href="./guide/server"><strong>Server Control</strong><span>Start/stop/restart · SIGHUP TLS reload · live logs</span></a>
<a href="./guide/fleet"><strong>Multi-Broker Fleet</strong><span>Shared PostgreSQL topology · atomic node switch</span></a>
<a href="./guide/database"><strong>SQLite &amp; Backups</strong><span>Read-only SQL runner · S3 snapshots · MCP setup</span></a>
</div>

</section>

<section class="lp-section">

<p class="lp-chip">Setup</p>

## Running in three steps {.lp-title}

<p class="lp-lead">One command starts the SPA, `/api` proxy, and local control agent. No clone or build step needed.</p>

<div class="lp-steps">

<div class="lp-step-card">
<span class="lp-step-badge">01 · Start</span>

### Run the all-in-one server

Run `bunx bunqueue-dashboard` or download a standalone binary. It serves the UI on `http://127.0.0.1:8080`, proxies `/api/*`, and starts the loopback control agent.

![Server Control showing process status, launch configuration, and live logs](./screenshots/server.png)

</div>

<div class="lp-step-card">
<span class="lp-step-badge">02 · Connect</span>

### Attach or start Bunqueue

Save up to 32 named server and agent profiles in **Settings** (tokens stay in memory only), or press **Start** in **Server Control** to run Bunqueue locally.

![Settings page with named broker and control agent profiles](./screenshots/settings.png)

</div>

<div class="lp-step-card">
<span class="lp-step-badge">03 · Use it</span>

### Manage every queue safely

Press `⌘K` to jump anywhere, inspect jobs, filter live SSE logs, change limits, and explore DAGs. Destructive actions require confirmation or fail closed when unsafe.

![Jobs Explorer with status filters, multi-select, and state-gated controls](./screenshots/jobs.png)

</div>

</div>

</section>

<section class="lp-section">

<p class="lp-chip">Install</p>

## Four ways to run it {.lp-title}

<p class="lp-lead">Every option serves the same app.</p>

::: code-group

```bash [Native binary (recommended)]
# macOS / Linux (SHA-256 verified, no Bun required):
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh
bunqueue-dashboard --open

# Windows PowerShell:
# irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex
```

```bash [bunx (Bun)]
bunx bunqueue-dashboard --open
# http://127.0.0.1:8080 (UI + /api proxy + control agent)
```

```bash [Docker & Compose]
docker run --rm -p 127.0.0.1:8080:80 \
  -e BUNQUEUE_URL=http://host.docker.internal:6790 \
  ghcr.io/egeominotti/bunqueue-dashboard:latest

# Or start Bunqueue + Dashboard together:
# docker compose up -d
```

```bash [From source]
git clone https://github.com/egeominotti/bunqueue-dashboard.git
cd bunqueue-dashboard && bun install && bun start
# Agent (:6800) + Dashboard (:5273) together
```

:::

<p style="margin-top: 22px;"><a class="lp-btn" href="./quickstart">Open the Quickstart →</a></p>

</section>

<section class="lp-section">

<p class="lp-chip">FAQ</p>

## Common questions {.lp-title}

<div class="lp-faq-list">

<details class="lp-faq-item" open>
<summary>Does it modify my Bunqueue server or database?</summary>
<div class="lp-faq-body">
<p>No. Standard screens call Bunqueue's public HTTP API (<code>:6790</code>). Flow, Workflow, Queue SDK, and S3 backup controls call the pinned public <code>bunqueue</code> client or CLI through the local loopback agent. The SQLite inspector opens a read-only connection in a timeout-enforced worker and allows <code>SELECT</code>-style queries only.</p>
</div>
</details>

<details class="lp-faq-item" open>
<summary>Is the control agent safe to expose on a network?</summary>
<div class="lp-faq-body">
<p>Direct listeners bind to <code>127.0.0.1</code> only and enforce locked CORS, an Origin allowlist, and a Host allowlist against DNS rebinding. Any LAN or reverse-proxied deployment returns <code>403</code> unless you configure <code>AGENT_TOKEN</code> for <code>/agent/*</code> and <code>BUNQUEUE_TOKEN</code> for <code>/api/*</code>. See <a href="./agent">Control Agent security</a>.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Where are my tokens and secrets stored?</summary>
<div class="lp-faq-body">
<p>In browser memory only. Server tokens, agent tokens, S3 credentials, and alert channel URLs are never written to <code>localStorage</code> and must never be placed in <code>VITE_*</code> build variables.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Why are DLQ retry, cancel, and purge disabled?</summary>
<div class="lp-faq-body">
<p>Bunqueue's HTTP endpoints for those actions do not yet support atomic generation, state, or reverse-dependency checks. A retry or delete could hit a recreated job or break a parent Flow DAG. The dashboard keeps them disabled and documents each gap in <a href="./known-issues">Known Issues</a>.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Can I run it against an existing Docker, Kubernetes, or systemd broker?</summary>
<div class="lp-faq-body">
<p>Yes. Start the all-in-one server with <code>BUNQUEUE_MANAGED=0 BUNQUEUE_URL=http://127.0.0.1:6790</code> for attach-only mode (process controls and stopped-only backup restores are hidden and rejected with <code>409</code>), or deploy the <a href="./deploy/docker">static Docker image</a>.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Does it support multiple brokers with PostgreSQL?</summary>
<div class="lp-faq-body">
<p>Yes. Add up to 32 named broker and agent profiles in <a href="./guide/settings">Settings</a>, then open <a href="./guide/fleet">Fleet</a> to check shared PostgreSQL namespaces, control each broker process, and switch the active node atomically.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Does it send any telemetry?</summary>
<div class="lp-faq-body">
<p>No. The app makes no analytics calls and only contacts the Bunqueue servers, S3 endpoints, or webhooks you configure.</p>
</div>
</details>

<details class="lp-faq-item">
<summary>Can I try it without installing Bunqueue?</summary>
<div class="lp-faq-body">
<p>Yes. The <a href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer">live demo</a> runs the real UI in your browser against an in-memory Bunqueue and agent shim. Every screen works immediately.</p>
</div>
</details>

</div>

</section>

<section class="lp-final">

## Start using bunqueue dashboard

<p>Launch locally with one command or test every screen in the live demo.</p>

<p class="lp-ctas">
<a class="lp-btn lp-btn-primary" href="https://egeominotti.github.io/bunqueue-dashboard/" target="_blank" rel="noreferrer">Open Live Demo →</a>
<a class="lp-btn" href="./quickstart">Quickstart</a>
<a class="lp-btn" href="./user-guide">User Guide</a>
</p>

</section>

</div>
