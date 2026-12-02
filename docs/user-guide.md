---
title: User Guide
description: Walkthrough of every screen in bunqueue dashboard, grouped the same way as the sidebar.
---

# User Guide

Every page in **bunqueue dashboard** has a dedicated guide covering what it shows, which actions are enabled, which endpoints it calls, and which operations fail closed.

::: tip Fast navigation
Press **`⌘K` / `Ctrl+K`** anywhere in the dashboard to jump to any page, open a job by ID or custom ID, open a queue, run global search, or switch active broker profiles.
:::

## Home & Fleet

<DocCards :columns="2" :items="[
  { title: 'Overview', description: 'Connection banner, clickable headline stat cards, top-6 queue health grid, and live SSE activity feed.', link: '/guide/overview' },
  { title: 'Fleet', description: 'Check multiple Bunqueue brokers, group shared PostgreSQL topologies, and switch active nodes atomically.', link: '/guide/fleet' }
]" />

## Queues & Jobs

<DocCards :columns="2" :items="[
  { title: 'Queues', description: 'Fleet-wide queue table with inline pause/resume, plus per-queue workers and priority bucket drill-in.', link: '/guide/queues' },
  { title: 'Jobs Explorer', description: 'Server-paginated single-queue job browser across all 8 states, delayed-job promotion, and CSV export.', link: '/guide/jobs' },
  { title: 'Search, Failures & History', description: 'Cross-profile job search, grouped failure signatures, retained 7-day metrics, and Prometheus setup.', link: '/guide/native-operations', badge: 'Native' },
  { title: 'Dead Letter Queue', description: 'Cross-queue dead-letter triage with failure reasons, attempt history, and CSV export.', link: '/guide/dlq' },
  { title: 'Cron Jobs', description: 'Schedule recurring jobs by cron expression or interval with timezone, priority, presets, and next-runs preview.', link: '/guide/cron' },
  { title: 'Job Flows', description: 'Interactive parent/child/dependency DAG viewer, all 5 FlowProducer creation modes, and paginated job methods.', link: '/guide/flows' },
  { title: 'Workflow Engine', description: 'Inspect durable workflow executions, waiting signals, saga compensation, and archive maintenance.', link: '/guide/workflows' }
]" />

## Monitoring

<DocCards :columns="2" :items="[
  { title: 'Metrics', description: '60-second throughput and backlog charts with hover crosshairs, error rate, and p50/p95/p99 latencies.', link: '/guide/metrics' },
  { title: 'Workers', description: 'Live worker registry with concurrency slots, hostname, PID, uptime, active job links, and stale-record cleanup.', link: '/guide/workers' },
  { title: 'Live Logs', description: 'Real-time fetch-based SSE job activity stream with queue, status, and text filters.', link: '/guide/logs' },
  { title: 'Alerts', description: 'Browser-local threshold rules with live sidebar breaching badge, toasts, and desktop notifications.', link: '/guide/alerts' }
]" />

## Control

<DocCards :columns="2" :items="[
  { title: 'Server Control', description: 'Start, stop, restart, edit launch env vars, stream logs, and trigger zero-downtime SIGHUP TLS reloads.', link: '/guide/server' },
  { title: 'Add Job', description: 'Enqueue single or repeated jobs with full RepeatOptions, backoff.maxDelay, stallTimeout, and dedup.', link: '/guide/add-job' },
  { title: 'Bulk Add Jobs', description: 'Import up to 10,000 validated jobs (64 MiB max) from a JSON array, NDJSON stream, or file.', link: '/guide/bulk-add' },
  { title: 'Job Inspector', description: 'Timeline, payload, result, logs, children, progressMessage, bounded Wait, Clone, and state-gated edits.', link: '/guide/job-inspector' },
  { title: 'Queue Control', description: 'Single-queue operations console: pause/resume, promote, rate/concurrency policies, stall/DLQ config, and Queue SDK.', link: '/guide/queue-control' },
  { title: 'DLQ Control', description: 'Single-queue dead-letter triage and CSV export under the fail-closed atomicity policy.', link: '/guide/dlq-control' },
  { title: 'Webhooks', description: 'Register HTTP callbacks scoped by queue and event type with optional HMAC signing and delivery counters.', link: '/guide/webhooks' },
  { title: 'Diagnostics', description: 'Health, disk status, latency ping, WS/SSE/TCP clients, GC compaction, heap stats, and CLI tips.', link: '/guide/diagnostics' },
  { title: 'Benchmark', description: 'Run isolated push/drain load tests on a dedicated per-tab queue with live charts and run history.', link: '/guide/benchmark' }
]" />

## Management

<DocCards :columns="2" :items="[
  { title: 'Database', description: 'Read-only SQLite table browser, schema/DDL viewer, and timeout-enforced SELECT query runner.', link: '/guide/database' },
  { title: 'MCP Server', description: 'Connect AI clients to bunqueue-mcp over stdio or Streamable HTTP (79 default tools plus opt-in Workflow and Agent tools).', link: '/guide/mcp' },
  { title: 'Usage', description: 'Lifetime job totals, error rate, memory footprint, uptime, and storage health.', link: '/guide/usage' },
  { title: 'S3 Backup', description: 'Configure S3-compatible backups, create snapshots on demand, and run stopped-only guarded restores.', link: '/guide/s3' },
  { title: 'Settings', description: 'Manage up to 32 named broker/agent profiles, session-only tokens, theme, and polling interval.', link: '/guide/settings' }
]" />

## Appendix

<DocCards :columns="2" :items="[
  { title: 'Classic Pages', description: 'First-generation view pages kept at *-classic routes under the additive codebase rule.', link: '/guide/classic' },
  { title: 'Pages & Routes', description: 'Complete table mapping every route in src/App.tsx to its component and API client.', link: '/pages' }
]" />
