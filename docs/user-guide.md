---
title: User Guide
description: Find the guide for each dashboard screen, listed in the same order as the menu of the app.
---

# User Guide

One guide per screen, in the order of the dashboard's menu. Each guide lists what you can do, the API calls behind it, and what is disabled on purpose.

::: tip Jump anywhere
Press `⌘K` or `Ctrl+K` in the dashboard to open a screen, a queue, a job by id, or another node.
:::

## Home

<DocCards :columns="2" :items="[
  { title: 'Overview', description: 'Whether all is well, what needs attention, and live activity.', link: '/guide/overview' }
]" />

## Queues and jobs

<DocCards :columns="2" :items="[
  { title: 'Queues', description: 'Live counts for every queue, pause and resume, per-queue limits.', link: '/guide/queues' },
  { title: 'Queue Control', description: 'Limits and policies of one queue in a single console.', link: '/guide/queue-control' },
  { title: 'Jobs Explorer', description: 'Browse the jobs of one queue by state and export them.', link: '/guide/jobs' },
  { title: 'Job Inspector', description: 'Everything about one job, and the actions its state allows.', link: '/guide/job-inspector' },
  { title: 'Add Job', description: 'Enqueue one job with every option.', link: '/guide/add-job' },
  { title: 'Bulk Add Jobs', description: 'Import many jobs from JSON or NDJSON.', link: '/guide/bulk-add' },
  { title: 'Search, Failures & History', description: 'Search across nodes, group failures, and read metric history.', link: '/guide/native-operations' },
  { title: 'Dead Letter Queue', description: 'Triage dead-lettered jobs across queues.', link: '/guide/dlq' },
  { title: 'DLQ Control', description: 'Dead-letter triage for one queue.', link: '/guide/dlq-control' },
  { title: 'Cron Jobs', description: 'Schedule jobs by cron expression or interval.', link: '/guide/cron' }
]" />

## Workflows

<DocCards :columns="2" :items="[
  { title: 'Workflow Engine', description: 'Inspect executions, signals, and compensation.', link: '/guide/workflows' },
  { title: 'Job Flows', description: 'View and create parent and child job trees.', link: '/guide/flows' }
]" />

## Monitoring

<DocCards :columns="2" :items="[
  { title: 'Workers', description: 'Connected workers, their slots, and active jobs.', link: '/guide/workers' },
  { title: 'Metrics', description: 'Throughput, backlog, error rate, and latency percentiles.', link: '/guide/metrics' },
  { title: 'Usage', description: 'Lifetime totals, memory, uptime, and storage health.', link: '/guide/usage' },
  { title: 'Benchmark', description: 'Measure push and drain throughput on an isolated queue.', link: '/guide/benchmark' },
  { title: 'Live Logs', description: 'The live stream of job events, with filters.', link: '/guide/logs' },
  { title: 'Audit & Read-only', description: 'The audit log, viewer mode, and server-managed brokers.', link: '/guide/audit' },
  { title: 'Alerts', description: 'Threshold rules that notify you in the browser.', link: '/guide/alerts' },
  { title: 'Webhooks', description: 'HTTP callbacks for job events.', link: '/guide/webhooks' }
]" />

## Server

<DocCards :columns="2" :items="[
  { title: 'Server Control', description: 'Start, stop, and configure Bunqueue, and read its logs.', link: '/guide/server' },
  { title: 'Fleet', description: 'Several brokers side by side, including Active-Active clusters.', link: '/guide/fleet' },
  { title: 'Database', description: 'Browse the Bunqueue SQLite file and run read-only queries.', link: '/guide/database' },
  { title: 'S3 Backup', description: 'Back up to S3 and restore while Bunqueue is stopped.', link: '/guide/s3' },
  { title: 'Relay', description: 'Relay namespaces, node leases, subscriptions, and retained messages.', link: '/guide/relay' },
  { title: 'MCP Server', description: 'Connect AI clients to Bunqueue through bunqueue-mcp.', link: '/guide/mcp' },
  { title: 'Diagnostics', description: 'Health, latency, connections, and memory of the broker.', link: '/guide/diagnostics' },
  { title: 'Settings', description: 'Nodes, tokens, theme, time zone, and refresh interval.', link: '/guide/settings' }
]" />

## Appendix

<DocCards :columns="2" :items="[
  { title: 'Classic Pages', description: 'First-generation screens kept at their classic routes.', link: '/guide/classic' },
  { title: 'Pages & Routes', description: 'Every route with its component and API client.', link: '/pages' }
]" />
