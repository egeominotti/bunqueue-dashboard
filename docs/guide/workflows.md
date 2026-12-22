---
title: Workflow Engine
description: Inspect durable Workflow Engine executions, send signals, control saga compensation, and archive terminal runs.
---

# Workflow Engine

Inspect durable workflow executions and operate the live Engine. You can start runs, send durable signals, cancel runs, resume or abandon saga compensation, and archive terminal records.

**Routes:** `/workflows`, `/workflows/executions`, `/workflows/waiting`, `/workflows/compensation`, `/workflows/archive` · **Needs:** Control agent

![Workflow Engine screen with runtime status and executions that need attention](../screenshots/workflows.png)

## What you can do

| Task | How |
| --- | --- |
| Start an execution | On `/workflows`, pick a workflow, enter the JSON input, and click **Start execution**. |
| Recover orphans | On `/workflows`, click **Recover orphaned** and confirm. |
| Reload your module | On `/workflows`, click **Reload definitions**. It re-imports `BUNQUEUE_WORKFLOW_MODULE` and swaps the Engine. |
| Browse executions | On `/workflows/executions`, filter by workflow name and state. |
| Cancel a run | Open a `running` or `waiting` execution and click **Cancel execution**. You can add a reason and tick **Run saga compensation**. |
| Send a signal | On `/workflows/waiting`, enter the exact event name and an optional JSON payload. Then click **Send durable signal** and confirm. |
| Resume or abandon compensation | On `/workflows/compensation`, click **Resume compensation** or **Abandon remainder** on a stuck run and confirm. |
| Archive or clean up | On `/workflows/archive`, set **Minimum age (hours)** and the states. Then click **Archive eligible** or **Delete eligible** and confirm. |

**Start execution** also takes an optional idempotency key (max 256 characters), a custom execution ID (max 128), and a timeout in ms. A cancel reason holds up to 512 characters.

### Connect the live Engine

Workflow handlers are your application code. The dashboard never fabricates handlers and never writes to the store directly.

1. Open [Server Control](/guide/server) and add the variables under **Environment variables** (saved as `extraEnv`).
2. Start the managed Bunqueue server.
3. Open any Workflow page. With a module configured, the dashboard sends an authenticated, idempotent initialization `POST`.

| Environment variable | Role | Default |
| --- | --- | --- |
| `BUNQUEUE_WORKFLOW_MODULE` | Absolute path to the JS or TS module that exports your workflows | None |
| `BUNQUEUE_WORKFLOW_QUEUE_NAME` | Internal step queue used by the Engine | `__wf:steps` |
| `BUNQUEUE_WORKFLOW_CONCURRENCY` | Worker concurrency, `1` to `1000` | `5` |
| `BUNQUEUE_WORKFLOW_POSTGRES_URL` | Optional PostgreSQL store. Must start with `postgres://` or `postgresql://`. | None |
| `BUNQUEUE_WORKFLOW_POSTGRES_NAMESPACE` | Namespace inside the PostgreSQL store | `default` |

The module exports a `workflows` array of official Bunqueue `Workflow` definitions. Or it exports a `registerWorkflowRuntime(engine)` function, or a default function, that registers definitions and handlers on the supplied `Engine`. An optional `workflowNames` string array feeds the start suggestions for callback-style modules. Registrations made inside the callback are also discovered.

## What you see

| Route | Shows |
| --- | --- |
| `/workflows` | Overview with runtime status, start execution, recover orphans, and reload definitions |
| `/workflows/executions` | Executions, filtered by workflow name and state |
| `/workflows/waiting` | Parked runs that wait for a durable event |
| `/workflows/compensation` | `compensating` and `compensation-stuck` runs, with every per-step rollback outcome |
| `/workflows/archive` | Retained terminal executions and the archive and cleanup controls |

- Each execution shows durable step progress, attempts, results, idempotency keys, loop occurrences, signals, branch decisions, definition identity, parent and child executions, pivot state, failure reasons, and per-step saga compensation outcomes.
- The execution states are `running`, `waiting`, `completed`, `failed`, `cancelled`, `compensating`, and `compensation-stuck`.
- The runtime panel shows the effective queue name, the concurrency, and the **Backend** (`sqlite` or `postgres` with its namespace).
- The Topbar shows the breadcrumb `Workflows / <Section>`. Filters, the active or archive store, the offset, the selected execution, and the detail tab (**Summary**, **History**, **Payloads**) live in the URL, so links and Back and Forward keep them.

## API calls

Every request goes to the Control agent.

| Action | Request |
| --- | --- |
| Stats, list, detail | `GET /workflows/stats`, `GET /workflows`, `GET /workflows/:id` with `kind=active` or `kind=archive`, every 5 s |
| Runtime status | `GET /workflows/runtime?target=`, every 5 s |
| **Engine health** | `GET /workflows/runtime/health?target=` |
| Initialize, reload | `POST /workflows/runtime/initialize?target=`, `POST /workflows/runtime/reload?target=` |
| Start, recover | `POST /workflows/start?target=`, `POST /workflows/recover?target=` |
| Archive, cleanup | `POST /workflows/archive?target=`, `POST /workflows/cleanup?target=` |
| Signal, cancel | `POST /workflows/:id/signal?target=`, `POST /workflows/:id/cancel?target=` |
| Compensation | `POST /workflows/:id/resume-compensation?target=`, `POST /workflows/:id/abandon-compensation?target=` |

- With the SQLite store, the agent opens the configured `dataPath` read-only and decodes Bunqueue's structured-clone MessagePack blobs.
- Runtime status polling only observes. It never imports handlers or starts workers.
- If `AGENT_TOKEN` is required, enter it in the auth prompt and initialization resumes.
- The agent closes the Engine before a server stop or restart.

## Limits

::: warning Commands are pinned to the local agent
Every Workflow Engine command is pinned to the local Control agent's managed TCP port and `dataPath`. A remote or mismatched target, a stopped server, a missing module, a malformed request body, or a maintenance request for non-terminal runs fails closed. When `AGENT_TOKEN` is set, every mutation needs a valid bearer token.
:::

- **Cleanup deletes active-store rows only.** **Delete eligible** permanently deletes eligible terminal rows from the active execution store. It never deletes archive records, and the confirmation says so.
- **Maintenance is terminal-only.** Archive and cleanup take only `completed`, `failed`, and `cancelled` runs at least **Minimum age (hours)** old (`720` by default). A request for any other state fails closed.
- **Reads are bounded.** A list request returns at most 100 summaries. The selected execution is decoded separately under explicit blob, depth, node, and string limits.
- **Heavy computation is slower in the native program.** It interprets your module instead of compiling it while it runs. Steps that wait on the network, a database, or an API are not affected. For CPU-bound steps, start the dashboard with `bunx bunqueue-dashboard`.
- **A missing table is not an error.** An absent `workflow_executions` table renders as an uninitialized store.
- **Fleet storage is per agent.** With the SQLite store, each profile uses its local agent's `dataPath`. It is not merged with PostgreSQL queue storage.

## Related

- [Job Flows](/guide/flows): `FlowProducer` parent and child job graphs.
- [Server Control](/guide/server): where you set `BUNQUEUE_WORKFLOW_MODULE` and manage the broker process.
- [Fleet](/guide/fleet): node-local Workflow storage next to shared PostgreSQL queues.
- [Control Agent](/agent): agent authentication, target pinning, and lifecycle handling.
