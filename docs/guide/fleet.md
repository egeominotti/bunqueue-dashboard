---
title: Fleet
description: Monitor every Bunqueue broker and its control agent, verify shared PostgreSQL topology, and start, stop, or switch nodes.
---

# Fleet

Monitor every configured broker and its paired control agent without switching the active node. Open it to verify a shared PostgreSQL cluster or to start, stop, or restart one broker.

**Route:** `/fleet` · **Needs:** Bunqueue HTTP API, Control agent · **Keys:** `⌘K` or `Ctrl+K` switch node

![Fleet screen with cluster telemetry and the broker table](../screenshots/fleet.png)

## What you can do

| Task | How |
| --- | --- |
| Add or edit nodes | Click **Manage nodes** to open `/settings`. |
| Probe every node now | Click **Refresh all**. |
| Switch the active broker | Click **Use node** on a card. The sidebar profile switcher and the Command Palette do the same. |
| Start, stop, or restart a broker | Click **Start**, **Stop**, or **Restart** on its card. **Stop** and **Restart** ask for confirmation. |
| Compact memory on every broker | Click **Compact all (GC)** and confirm. |
| Inspect one node in depth | Switch to it, then open `/server` or `/diagnostics` to see endpoints and copy ids and paths. |

Switching is atomic. In-flight polls abort and the previous broker's data clears before the new node renders on any page.

### Set up a PostgreSQL fleet

1. Start every broker with the same `BUNQUEUE_POSTGRES_URL` and `BUNQUEUE_POSTGRES_NAMESPACE`, and with unique HTTP and TCP ports.
2. Run one control agent beside each broker, each on its own URL.
3. In [Settings](/guide/settings), add one profile per broker with its API URL, agent URL, server token, and agent token.
4. Open `/fleet` and check that the brokers share one group under **Shared PostgreSQL topology**.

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

To test the setup end to end, run the disposable three-broker PostgreSQL gate against Bunqueue and three authenticated agents:

```bash
bun run test:e2e:postgres-fleet
```

The [Benchmark](/guide/benchmark) consumer requests explicit owner and lease tokens and forwards them on heartbeat, acknowledge, and compensation calls, so PostgreSQL claims stay valid across brokers.

## What you see

| Panel | Content |
| --- | --- |
| Summary | **Configured nodes**, **Healthy APIs** (`healthy/total`), and **PostgreSQL clusters**. |
| **Cluster Telemetry** | **Active Brokers**, **Fleet Throughput**, **Worst Latency**, and **Aggregate RSS**. Hidden when no broker reports telemetry. |
| **Active-Active HA Brokers** | One row per broker, marked `DIRECT` (a configured profile) or `PEER` (a cluster member without a profile). Status is `ONLINE`, `DRAINING`, `STALE`, `DEGRADED`, or `OFFLINE`. |
| **Shared PostgreSQL topology** | Brokers grouped by PostgreSQL target and namespace. A different target or namespace forms its own group, so a misconfigured broker stands out. |
| Node cards | Separate dots for the Bunqueue API (with version) and the agent (managed or `external`). Also the storage driver and cluster target. |

### Shared and node-local state

In PostgreSQL mode, part of the state is shared by the namespace and part stays on each node.

| Scope | Behavior in PostgreSQL mode |
| --- | --- |
| Queues, jobs, FlowProducer DAGs, DLQ, crons, worker registry, queue and group limits, deduplication, durable events, metrics | Shared under the namespace. Visible through any healthy broker in the group. |
| Broker lifecycle, launch config, health, memory, connections, process logs | Node-local. Fleet sends each command to that card's agent. |
| **Webhooks** | Broker-local in Bunqueue, not a PostgreSQL-wide registry. Configure and inspect them on each node. |
| **Workflow Engine** | Uses each profile's local agent `dataPath` and module handlers. State is not merged with PostgreSQL queue storage. |
| **Database** and **S3 Backup** | SQLite-only. Both screens show a notice instead of touching unrelated files. |
| **Alerts** | Browser-local. Live reads follow the active profile. |

## API calls

| Action | Request |
| --- | --- |
| Probe a node | `GET /health`, `GET /dashboard`, and `GET /ready` on the broker, `GET /control/status` on its agent, every 10 s |
| Start, stop, restart | `POST /control/start`, `POST /control/stop`, `POST /control/restart` on that node's agent |
| Compact all (GC) | `POST /gc` on each reachable broker |

Each probe has a 7.5 s deadline and uses that profile's own tokens. Failures are isolated per endpoint, so one unreachable broker or agent never blocks the healthy cards.

## Limits

::: warning Upgrade a shared PostgreSQL namespace as one unit
When a Bunqueue release migrates the PostgreSQL schema, stop or coordinate every broker in the namespace before you upgrade. Older brokers cannot join a migrated schema, so all members must run the upgraded version before normal traffic resumes.
:::

- **Stop and Restart interrupt work.** In-flight jobs on that broker can be interrupted, so both actions ask for confirmation.
- **External agents cannot manage processes.** **Start**, **Stop**, and **Restart** appear only for managed brokers.
- **Tokens are not persisted.** Server and agent tokens are stored per profile, in memory only. Profile names and URLs survive a reload; re-enter tokens in a new browser session.
- **Server-managed nodes are fixed.** Brokers in the server's `DASHBOARD_BROKERS` appear as `(server)` nodes. The dashboard server proxies them, so read-only mode and the audit log cover them, and you cannot edit or remove their URLs.
- **Restricted connections.** With managed brokers or read-only mode, the browser reaches only `(server)` nodes and the server's own `/api` by default. See [Audit & Read-only](/guide/audit#server-managed-brokers).

## Related

- [Settings](/guide/settings): add, edit, and switch connection profiles and tokens.
- [Server Control](/guide/server): process logs, environment variables, and storage of the active broker.
- [Benchmark](/guide/benchmark): lease-aware throughput tests on SQLite or PostgreSQL brokers.
- [Webhooks](/guide/webhooks): broker-local HTTP callbacks for job events.
