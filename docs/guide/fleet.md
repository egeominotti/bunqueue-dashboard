---
title: Fleet
description: Monitor multiple Bunqueue brokers, manage paired control agents, and verify shared PostgreSQL topology.
---

# Fleet

Monitor every configured Bunqueue broker and its paired control agent without switching the active node, verify shared PostgreSQL clustering, and run per-node lifecycle commands.

**Route:** `/fleet` (or press `⌘K` / `Ctrl+K` from any screen to switch active nodes).

## Multi-broker PostgreSQL topology

Configure one connection profile per broker and run one control agent beside each broker:

```mermaid
flowchart LR
  UI["Dashboard"]
  A1["Agent A"] --> B1["Bunqueue A"]
  A2["Agent B"] --> B2["Bunqueue B"]
  A3["Agent C"] --> B3["Bunqueue C"]
  UI --> A1
  UI --> A2
  UI --> A3
  UI --> B1
  UI --> B2
  UI --> B3
  B1 --> PG[("PostgreSQL")]
  B2 --> PG
  B3 --> PG
```

Every broker joining the same cluster must share `BUNQUEUE_POSTGRES_URL` and `BUNQUEUE_POSTGRES_NAMESPACE`, while using unique HTTP/TCP ports and a unique agent URL. Add each profile in [Settings](/guide/settings) with its own API URL, agent URL, server token, and agent token.

## What you see

- Three summary cards show configured nodes, healthy API count (`healthy/total`), and detected PostgreSQL clusters.
- The Shared PostgreSQL topology card groups brokers reporting the same `BUNQUEUE_POSTGRES_URL` target and `BUNQUEUE_POSTGRES_NAMESPACE`. Different targets or namespaces split into separate groups so misconfigurations show up immediately.
- Each node card reports independent reachability dots for the Bunqueue API (with version) and paired control agent (managed or external mode), plus the storage driver and cluster target.

## What you can do

- Click **Use node** on any card (or use the Sidebar profile switcher or `⌘K` / `Ctrl+K` Command Palette) to switch the active broker atomically. In-flight polls abort and previous-broker data clears before the new node renders across every dashboard page.
- Click **Start**, **Stop**, or **Restart** on a managed node card to control that broker through its paired agent. **Stop** and **Restart** ask for confirmation; lifecycle buttons are hidden for `external` agents.
- Click **Manage nodes** to jump straight to `/settings`, click **Refresh all** to probe every node immediately, or inspect endpoints and copy IDs/paths on `/server` and `/diagnostics` after selecting a node.

## Controls, options & behavior

- Fleet polls every **10 seconds** with a **7.5-second** per-probe deadline and endpoint-level failure isolation, so one unreachable broker or agent never blocks healthy cards.
- Server and agent bearer tokens are stored separately per profile in memory only. Profile names and URLs persist across reloads, while tokens must be re-entered in a new browser session.
- Brokers listed in the server's `DASHBOARD_BROKERS` appear as `(server)` nodes: the dashboard server proxies them, so read-only mode and the audit log cover them, and their URLs cannot be edited or removed. When the server restricts connections (the default with managed brokers or read-only mode), only those nodes and the server's own `/api` are reachable. See [Audit log and read-only mode](/guide/audit#server-managed-brokers).
- Run the disposable three-broker PostgreSQL E2E gate against Bunqueue and three authenticated agents:

```bash
bun run test:e2e:postgres-fleet
```

The [Benchmark](/guide/benchmark) consumer requests explicit owner and lease tokens and forwards them on heartbeat, acknowledge, and compensation calls so PostgreSQL claims stay valid across brokers.

## Shared versus node-local state

| Scope | Behavior in PostgreSQL mode |
| --- | --- |
| Queues, jobs, FlowProducer DAGs, DLQ, crons, worker registry, queue/group limits, deduplication, durable events, and metrics | Shared under the PostgreSQL namespace and visible through any healthy broker in that group. |
| Broker lifecycle, launch config, health, memory/connections, and process logs | Node-local. Fleet sends each command to that card's paired control agent. |
| **Webhooks** | Broker-local in Bunqueue (not a PostgreSQL-wide registry). Configure and inspect them on each intended node. |
| **Workflow Engine** | Uses each profile's local agent `dataPath` and module handlers. State is not merged automatically with PostgreSQL queue storage. |
| **Database** and **S3 Backup** | Unavailable in PostgreSQL mode (SQLite-only). Both pages show an explicit SQLite-only notice instead of touching unrelated files. |
| **Alerts** | Browser-local. Live reads follow the currently active profile. |

## Safety & limits

::: warning Upgrade a shared PostgreSQL namespace as one unit
When a Bunqueue release migrates the PostgreSQL schema, stop or coordinate every broker sharing a namespace before upgrading; all members must run the upgraded Bunqueue version before normal traffic resumes because older brokers cannot join a migrated schema.
:::

- Stopping or restarting a broker can interrupt in-flight jobs on that node, so both actions prompt for confirmation.
- External agents cannot manage broker processes; Start, Stop, and Restart appear only for managed brokers.

## Related pages

- [Settings](/guide/settings): add, edit, and switch multi-node connection profiles and bearer tokens.
- [Server Control](/guide/server): inspect process logs, environment variables, and storage details on the active broker.
- [Benchmark](/guide/benchmark): run lease-aware throughput tests across SQLite or PostgreSQL brokers.
- [Webhooks](/guide/webhooks): configure broker-local HTTP job event callbacks.
