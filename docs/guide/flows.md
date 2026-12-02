---
title: Job Flows
description: Explore parent/child and dependency DAGs, create FlowProducer trees, and run safe Flow Job methods through the paired control agent.
---

# Job Flows

Visualize multi-job dependency graphs over HTTP and run Bunqueue's official `FlowProducer` and safe `Job` methods through the local control agent.

**Route:** `/flows` (the URL preserves the loaded root, selected DAG node, and active tool for Back/Forward navigation and shareable links).

## What you see & do

Three URL-synced tabs split read-only graph exploration from agent-backed creation and job operations:

| Tool | Transport | Capabilities |
| --- | --- | --- |
| **Explore** | Public HTTP API | Renders parent/child and dependency DAGs by depth, colors every node by state (including `waiting-children`), highlights graph anomalies, and links any node to [Job Inspector](/guide/job-inspector) with an inline Job ID copy button |
| **Create** | Local agent to managed TCP port | Executes all 5 official `FlowProducer` methods (`add`, `addBulk`, `addChain`, `addBulkThen`, `addTree`) from editable JSON and shows the atomic broker response |
| **Job methods** | Local agent to managed TCP port | Runs safe inspection and mutation methods against a pinned `(id, queueName)` target and shows the raw broker response |

For BullMQ-compatible trees (`add`, `addBulk`, `addBulkThen`), children run before their parent. Legacy `addChain` and `addTree` retain their documented execution direction.

## Exploring a flow DAG (HTTP)

The **Explore** tab builds its graph from public HTTP job snapshots (`parentId`, `childrenIds`, `dependsOn`), keeping links from Jobs and Job Inspector portable even without a control agent:

1. Paste any job ID or click **View flow** in [Job Inspector](/guide/job-inspector).
2. The explorer climbs `parentId` up to **100 levels** to find the flow root.
3. From the root, it walks up to **500 nodes** across `childrenIds` and `dependsOn`.
4. Bunqueue records canonical children in both `childrenIds` and `dependsOn`. The explorer collapses each symmetric pair into one **solid** parent-to-child edge and draws additional non-structural `dependsOn` links (such as sibling ordering) as **dashed** edges.

Every job snapshot must explicitly carry `parentId` (`string | null`), `childrenIds` (array), and `dependsOn` (array). Missing fields, inconsistent backlinks, traversal caps, and true dependency cycles are surfaced beside the graph rather than hidden.

## Broker-native `FlowProducer` and `Job` methods

All safe remote `Job` methods live under **Job methods**:

- Run `FlowProducer.getFlow` with explicit integer `depth` and `maxChildren` bounds from `0` to `500` to view a state-aware tree plus raw agent JSON (`flow: null` renders an explicit not-found state), or inspect `toJSON` and `asJSON`.
- Inspect dependencies with `getDependencies` (supporting optional **processed** and **unprocessed** `cursor` and `count` pagination up to `1000` per page), `getDependenciesCount`, `getChildrenValues`, `getFailedChildrenValues`, and `getIgnoredChildrenFailures`.
- Run state predicates, bounded `waitUntilFinished` (wired to the agent's shared `shutdownSignal` so waits abort cleanly when the agent or managed broker stops), `updateProgress`, `log`, delay and priority updates (requiring a runnable job), log retention, deduplication, `promote` (requiring a delayed job), and explicit `removeChildDependency`.

### `Job.updateProgress` rules

Both Bunqueue progress forms are validated before contacting the broker:

- Numeric progress accepts values in `0-100` with an optional string message.
- Object progress accepts strict JSON up to **65,536 UTF-8 bytes** and uses Bunqueue's canonical wire encoding (numeric progress `0` with the serialized object in the progress-message field). Passing a separate message alongside object progress is rejected, as are cycles, custom prototypes, unsafe keys, sparse arrays, non-finite numbers, and excessive nesting.

## Safety & limits

::: warning Flow-unsafe mutations and worker-lease methods fail closed
- Payload replacement (`updateData`), `retry`, `remove`, and `removeUnprocessedChildren` are disabled in the UI and rejected by both the browser transport and the agent (including direct service calls) because they lack atomic topology and generation preconditions.
- Runtime worker-lease methods (`extendLock`, `moveToCompleted`, `moveToFailed`, `moveToWait`, `moveToDelayed`, `moveToWaitingChildren`, and process-local `discard()`) belong to the active Worker owning the lease token and are never exposed as operator buttons.
:::

- **Create** and **Job methods** talk only to the local control agent's managed TCP port. If the dashboard targets another broker, commands fail closed rather than mutating the wrong server.
- HTTP job ID validation preserves path-safe punctuation (`:`, `@`, `+`) and rejects spaces, `/`, `%`, `.`, and `..` on both input and server-returned neighbor IDs before issuing requests.
- Recently viewed roots are stored per server target. When bearer auth is active, recent roots stay in memory only and reset with credentials.

## Related pages

- [Job Inspector](/guide/job-inspector): inspect a node's full payload, logs, and click **View flow**.
- [Workflow Engine](/guide/workflows): inspect durable multi-step workflows, signals, and saga compensations.
- [Control Agent](/agent): review managed TCP pinning and `AGENT_TOKEN` security.
- [Live Demo](https://egeominotti.github.io/bunqueue-dashboard/): explore a sample order-processing DAG preloaded in the browser.
