---
title: Workflow Engine
description: Inspect Bunqueue Workflow Engine executions, durable decisions, signals, nested runs, and saga compensations.
---

# Workflow Engine

Inspect durable workflow executions from SQLite and operate live handlers: start runs, send durable signals, resume or abandon saga compensations, and archive terminal records.

**Routes:** `/workflows` (Overview), `/workflows/executions`, `/workflows/waiting`, `/workflows/compensation`, and `/workflows/archive`.

Nested sections show clickable parent breadcrumbs (`Workflows / <Section>`) in the Topbar. Filters, active/archive store, offset, selected execution, and detail tabs stay encoded in the URL for shareable links and Back/Forward history.

## What you see across views

| Route | Purpose |
| --- | --- |
| `/workflows` | Command-center overview: runtime status, start execution, recover orphans, reload definitions |
| `/workflows/executions` | Filter and browse active executions by workflow name and state |
| `/workflows/waiting` | Isolate parked runs awaiting durable events and send signals |
| `/workflows/compensation` | Combine `compensating` and `compensation-stuck` runs and inspect every per-step rollback outcome |
| `/workflows/archive` | Audit retained terminal executions, archive old terminal runs, or clean eligible active terminal rows |

Each execution shows durable step progress, attempts, results, idempotency keys, loop occurrences, signals, branch decisions, definition identity, parent/child executions, pivot state, failure reasons, and per-step saga compensation outcomes.

## Connect the live Engine

Workflow handlers are user application code, so the dashboard never fabricates handlers or writes to SQLite directly. Configure these variables under **Server -> Extra environment** ([Server Control](/guide/server)) and start the managed Bunqueue server:

| Environment variable | Role | Default |
| --- | --- | --- |
| `BUNQUEUE_WORKFLOW_MODULE` | Absolute path to the JS/TS module exporting your workflows | None |
| `BUNQUEUE_WORKFLOW_QUEUE_NAME` | Internal step queue used by the Engine | `__wf:steps` |
| `BUNQUEUE_WORKFLOW_CONCURRENCY` | Worker concurrency (`1-1000`) | `5` |

Your module can export either a `workflows` array of official Bunqueue `Workflow` definitions, or a `registerWorkflowRuntime(engine)` (or default) function that registers definitions and handlers on the supplied `Engine`.

An optional `workflowNames` string array populates start-execution suggestions for callback-style modules (registrations inside the callback are also discovered automatically). The runtime panel displays the effective queue name and concurrency.

## Controls, options & behavior

- The control agent opens the configured SQLite `dataPath` read-only for observability and decodes Bunqueue's official structured-clone MessagePack blobs. List views return bounded summaries; the selected execution is decoded separately under explicit blob, depth, node, and string limits. An absent `workflow_executions` table renders cleanly as an uninitialized store.
- Runtime status polling is strictly observational and never imports handlers or starts workers.
- Opening a Workflow page triggers an authenticated, idempotent initialization `POST` when a module is configured. If `AGENT_TOKEN` is required, enter it in the auth prompt and initialization resumes automatically.
- **Reload definitions** is an explicit command that re-imports `BUNQUEUE_WORKFLOW_MODULE` and swaps the Engine cleanly. The agent also closes the Engine before server stop or restart.
- Operator actions are scoped to each section: start a workflow with JSON input or recover orphans on `/workflows`; deliver an exact event name and optional JSON payload on `/workflows/waiting`; resume or abandon stuck compensations (after confirmation) on `/workflows/compensation`; archive old `completed`/`failed` executions or permanently delete eligible terminal rows still in the active store on `/workflows/archive`.

## Safety & limits

::: warning Managed-target pinning and `AGENT_TOKEN` enforcement
Every Workflow Engine command is pinned to the local control agent's managed TCP port and `dataPath`. A remote or mismatched target, stopped server, missing module, malformed request body, or non-terminal maintenance request fails closed. Whenever `AGENT_TOKEN` is set, every mutation requires a valid bearer token.
:::

- Cleanup permanently deletes only eligible terminal rows in the active execution store; it never deletes archive records, and the confirmation states that boundary explicitly.
- In Fleet setups, Workflow Engine storage uses each profile's local agent `dataPath` and is not merged automatically with PostgreSQL queue storage.

## Related pages

- [Job Flows](/guide/flows): visualize and run `FlowProducer` parent/child job DAGs.
- [Server Control](/guide/server): set `BUNQUEUE_WORKFLOW_MODULE` and manage the broker process.
- [Fleet](/guide/fleet): compare node-local Workflow storage with shared PostgreSQL queues.
- [Control Agent](/agent): review agent authentication, target pinning, and lifecycle handling.
