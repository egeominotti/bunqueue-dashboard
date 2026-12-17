---
title: User Guide
description: Find the guide for each dashboard screen, grouped the same way as the sidebar of the app.
---

# User Guide

One guide per screen, grouped like the dashboard's sidebar. Each guide lists what you can do, the API calls behind it, and what is disabled on purpose.

::: tip Jump anywhere
Press `⌘K` or `Ctrl+K` in the dashboard to open a screen, a queue, a job by id, or another node.
:::

## Home & Fleet

<DocCards :columns="2" :items="[
  { title: 'Overview', description: 'Connection state, headline counts, queue health, and live activity.', link: '/guide/overview' },
  { title: 'Fleet', description: 'Several brokers side by side, including Active-Active clusters.', link: '/guide/fleet' }
]" />

## Queues & Jobs

<DocCards :columns="2" :items="[
  { title: 'Queues', description: 'Live counts for every queue, pause and resume, per-queue limits.', link: '/guide/queues' },
  { title: 'Jobs Explorer', description: 'Browse the jobs of one queue by state and export them.', link: '/guide/jobs' },
  { title: 'Search, Failures & History', description: 'Search across nodes, group failures, and read metric history.', link: '/guide/native-operations' },
  { title: 'Dead Letter Queue', description: 'Triage dead-lettered jobs across queues.', link: '/guide/dlq' },
  { title: 'Cron Jobs', description: 'Schedule jobs by cron expression or interval.', link: '/guide/cron' },
  { title: 'Job Flows', description: 'View and create parent and child job trees.', link: '/guide/flows' },
  { title: 'Workflow Engine', description: 'Inspect executions, signals, and compensation.', link: '/guide/workflows' }
]" />

## Monitoring

<DocCards :columns="2" :items="[
  { title: 'Metrics', description: 'Throughput, backlog, error rate, and latency percentiles.', link: '/guide/metrics' },
  { title: 'Workers', description: 'Connected workers, their slots, and active jobs.', link: '/guide/workers' },
  { title: 'Relay', description: 'Relay namespaces, node leases, subscriptions, and retained messages.', link: '/guide/relay' },
  { title: 'Live Logs', description: 'The live stream of job events, with filters.', link: '/guide/logs' },
  { title: 'Alerts', description: 'Threshold rules that notify you in the browser.', link: '/guide/alerts' }
]" />

## Control

<DocCards :columns="2" :items="[
  { title: 'Server Control', description: 'Start, stop, and configure Bunqueue, and read its logs.', link: '/guide/server' },
  { title: 'Add Job', description: 'Enqueue one job with every option.', link: '/guide/add-job' },
  { title: 'Bulk Add Jobs', description: 'Import many jobs from JSON or NDJSON.', link: '/guide/bulk-add' },
  { title: 'Job Inspector', description: 'Everything about one job, and the actions its state allows.', link: '/guide/job-inspector' },
  { title: 'Queue Control', description: 'Limits and policies of one queue in a single console.', link: '/guide/queue-control' },
  { title: 'DLQ Control', description: 'Dead-letter triage for one queue.', link: '/guide/dlq-control' },
  { title: 'Webhooks', description: 'HTTP callbacks for job events.', link: '/guide/webhooks' },
  { title: 'Diagnostics', description: 'Health, latency, connections, and memory of the broker.', link: '/guide/diagnostics' },
  { title: 'Benchmark', description: 'Measure push and drain throughput on an isolated queue.', link: '/guide/benchmark' }
]" />

## Management

<DocCards :columns="2" :items="[
  { title: 'Database', description: 'Browse the Bunqueue SQLite file and run read-only queries.', link: '/guide/database' },
  { title: 'MCP Server', description: 'Connect AI clients to Bunqueue through bunqueue-mcp.', link: '/guide/mcp' },
  { title: 'Usage', description: 'Lifetime totals, memory, uptime, and storage health.', link: '/guide/usage' },
  { title: 'S3 Backup', description: 'Back up to S3 and restore while Bunqueue is stopped.', link: '/guide/s3' },
  { title: 'Settings', description: 'Nodes, tokens, theme, time zone, and refresh interval.', link: '/guide/settings' },
  { title: 'Audit & Read-only', description: 'The audit log, viewer mode, and server-managed brokers.', link: '/guide/audit' }
]" />

## Appendix

<DocCards :columns="2" :items="[
  { title: 'Classic Pages', description: 'First-generation screens kept at their classic routes.', link: '/guide/classic' },
  { title: 'Pages & Routes', description: 'Every route with its component and API client.', link: '/pages' }
]" />
