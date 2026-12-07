---
title: Job Flows
description: Explore the parent, child, and dependency graph of a job, create FlowProducer trees, and run safe Flow Job methods.
---

# Job Flows

Explore the parent, child, and dependency graph of any job over HTTP. Create flows and run Bunqueue's official `FlowProducer` and safe `Job` methods through the local Control agent.

**Route:** `/flows` · **Needs:** Bunqueue HTTP API for **Explore**, Control agent for **Create** and **Job methods**

![Job Flows screen with a parent and child job graph](../screenshots/flows.png)

## What you can do

| Task | How |
| --- | --- |
| Explore a flow | In **Explore**, paste any job ID and click **Load Flow**. Or click **View flow** in [Job Inspector](/guide/job-inspector). |
| Inspect a node | Select it in the graph, then open it in Job Inspector or copy its job ID. |
| Create a flow | In **Create**, pick `add`, `addBulk`, `addChain`, `addBulkThen`, or `addTree` and edit the JSON. The atomic broker response is shown. |
| Run a job method | In **Job methods**, pin a job ID and queue name, then run a method. The raw broker response is shown. |
| Share or return to a view | Copy the URL. It keeps `root`, `node`, and `mode` (`explore`, `create`, `operations`), and works with Back and Forward. |

With `add`, `addBulk`, and `addBulkThen`, children run before their parent. The legacy `addChain` and `addTree` keep their documented execution direction.

## What you see

### Explore

The graph is built from public HTTP job snapshots, so links from Jobs and Job Inspector work without a Control agent.

- The explorer climbs `parentId` up to 100 levels to find the flow root.
- From the root it walks up to 500 nodes across `childrenIds` and `dependsOn`.
- Nodes are laid out by depth and colored by state, including `waiting-children`.
- Bunqueue records a child in both `childrenIds` and `dependsOn`. Each such pair becomes one solid parent-to-child edge. Other `dependsOn` links, such as sibling ordering, are dashed.
- Every snapshot must carry `parentId` (`string | null`), `childrenIds` (array), and `dependsOn` (array). Missing fields, inconsistent backlinks, traversal caps, and true dependency cycles are listed beside the graph, not hidden.

### Job methods

| Group | Methods |
| --- | --- |
| Tree | `FlowProducer.getFlow` with integer `depth` and `maxChildren` from `0` to `500`. It shows a state-aware tree plus raw JSON, and `flow: null` renders as not found. |
| Snapshot | `toJSON`, `asJSON` |
| State | `getState`, `isWaiting`, `isActive`, `isDelayed`, `isCompleted`, `isFailed`, `isWaitingChildren` |
| Dependencies | `getDependencies`, `getDependenciesCount`, `getChildrenValues`, `getFailedChildrenValues`, `getIgnoredChildrenFailures` |
| Parent results | `getParentResult`, `getParentResults` for up to 1,000 IDs |
| Wait | `waitUntilFinished` from `1` to `60,000` ms. It aborts when the agent or the managed broker stops. |
| Mutations | `updateProgress`, `log`, `clearLogs`, `changeDelay`, `changePriority`, `promote`, `removeChildDependency`, `removeDeduplicationKey` |

`getDependencies` pages processed and unprocessed children separately, each with an optional `cursor` and a `count` up to `1000`. `changeDelay` and `changePriority` need a runnable job, and `promote` needs a delayed job.

`updateProgress` validates both progress forms before it contacts the broker:

| Form | Rule |
| --- | --- |
| Number | `0` to `100`, with an optional string message |
| Object | Strict JSON up to 65,536 UTF-8 bytes. Sent as progress `0` with the serialized object in the progress-message field. |

Object progress rejects a separate message, cycles, custom prototypes, unsafe keys, sparse arrays, non-finite numbers, and nesting deeper than 32 levels.

## API calls

**Explore** calls the Bunqueue HTTP API. Every other request goes to the Control agent.

| Action | Request |
| --- | --- |
| Explore | `GET /jobs/:id`, one per node |
| Create | `POST /flows/create?target=` |
| `getFlow` | `GET /flows/tree?id=&queueName=&depth=&maxChildren=&target=` |
| Read methods | `GET /flows/jobs/:id/:op?queueName=&target=` |
| `waitUntilFinished` | `GET /flows/jobs/:id/waitUntilFinished?queueName=&target=&ttl=` |
| Mutations | `POST /flows/jobs/:id/:op?queueName=&target=` |
| Parent results | `POST /flows/results?target=` |

## Limits

::: warning Flow-unsafe mutations and worker-lease methods are disabled
- `updateData`, `retry`, `remove`, and `removeUnprocessedChildren` are disabled in the UI and rejected by the browser transport and the agent, including direct service calls. They lack atomic topology and generation preconditions.
- The worker-lease methods `extendLock`, `moveToCompleted`, `moveToFailed`, `moveToWait`, `moveToDelayed`, `moveToWaitingChildren`, and the process-local `discard()` belong to the Worker that owns the lease token. They are never operator buttons.
:::

- **Agent tabs reach one broker.** **Create** and **Job methods** talk only to the local Control agent's managed TCP port. If the dashboard targets another broker, commands fail closed so they cannot change the wrong server.
- **Job IDs are checked before any request.** Path-safe punctuation such as `:`, `@`, and `+` is kept. Spaces, `/`, `\`, `?`, `#`, and IDs that resolve to `.` or `..` are rejected, for typed IDs and for neighbor IDs the server returns.
- **Recent roots are stored per server target.** With bearer auth active they stay in memory only and reset with the credentials.

## Related

- [Job Inspector](/guide/job-inspector): a node's full payload and logs, and the **View flow** button.
- [Workflow Engine](/guide/workflows): durable multi-step workflows, signals, and saga compensation.
- [Control Agent](/agent): managed TCP pinning and `AGENT_TOKEN` security.
- [Live Demo](https://egeominotti.github.io/bunqueue-dashboard/): a sample order-processing DAG preloaded in the browser.
