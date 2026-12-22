---
title: MCP Server
description: Connect AI agents to Bunqueue through the bunqueue-mcp server over stdio or Streamable HTTP, and guard its destructive tools.
---

# MCP Server

Connect an AI agent (Claude Desktop, Claude Code, or another MCP client) to Bunqueue through `bunqueue-mcp`, the Model Context Protocol server that ships with Bunqueue.

The dashboard's `/mcp` screen has **stdio** and **Streamable HTTP** tabs with these snippets ready to copy. `bunqueue-mcp` runs as a separate process, so that screen is a setup and capability reference, not a live monitor.

![MCP screen with client configuration snippets ready to copy](../screenshots/mcp.png)

## Before you start

- `bun` on the `PATH` of your MCP client.
- A way to reach Bunqueue: its SQLite file (`DATA_PATH`), or its TCP port (`6789`, separate from HTTP `6790`).
- The broker token, when the broker requires authentication.

## Steps

### 1. Install the runtime

Install `bunqueue` and its optional peer dependency `@modelcontextprotocol/sdk` in a dedicated directory.

```bash
mkdir bunqueue-mcp-runtime
cd bunqueue-mcp-runtime
bun add bunqueue @modelcontextprotocol/sdk
```

### 2. Add the server to your MCP client

The default transport is stdio: the MCP client launches the server itself. Pick **Embedded** mode to read the SQLite file directly, or **TCP** mode to connect to a running broker.

::: code-group

```json [Embedded (SQLite file)]
{
  "mcpServers": {
    "bunqueue": {
      "command": "bun",
      "args": ["/absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp"],
      "env": { "DATA_PATH": "./data/bunq.db" }
    }
  }
}
```

```json [TCP (running broker)]
{
  "mcpServers": {
    "bunqueue": {
      "command": "bun",
      "args": ["/absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp"],
      "env": {
        "BUNQUEUE_MODE": "tcp",
        "BUNQUEUE_HOST": "localhost",
        "BUNQUEUE_PORT": "6789",
        "BUNQUEUE_TOKEN": "your-token"
      }
    }
  }
}
```

:::

For Claude Desktop, add the JSON to `claude_desktop_config.json`. For Claude Code, register the server from the CLI:

```bash
claude mcp add bunqueue -- bun /absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp
```

### 3. Optional: serve Streamable HTTP

To expose MCP over HTTP instead of stdio, start the server yourself with `BUNQUEUE_MCP_TRANSPORT=http`.

```bash
BUNQUEUE_MCP_TRANSPORT=http \
BUNQUEUE_MCP_HTTP_TOKEN=your-http-token \
BUNQUEUE_MCP_CONFIRM=destructive \
  bun /absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp
```

## Check that it works

Run the doctor before you attach an agent. It verifies package wiring, transport settings, and broker connectivity, and prints JSON.

```bash
bun /absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp --doctor --json
```

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATA_PATH` | SQLite file for Embedded mode, the default. |
| `BUNQUEUE_MODE`, `BUNQUEUE_HOST`, `BUNQUEUE_PORT`, `BUNQUEUE_TOKEN` | TCP mode: `tcp`, the broker host, its TCP port, and its token. |
| `BUNQUEUE_MCP_TRANSPORT` | `http` enables Streamable HTTP instead of `stdio`. |
| `BUNQUEUE_MCP_HTTP_HOST`, `BUNQUEUE_MCP_HTTP_PORT`, `BUNQUEUE_MCP_HTTP_PATH` | Bind host (`127.0.0.1`), port (`3333`), and URL path (`/mcp`). |
| `BUNQUEUE_MCP_HTTP_TOKEN` | Bearer token. Required whenever you bind a non-loopback host. |
| `BUNQUEUE_MCP_HTTP_ALLOWED_ORIGINS` | Browser origins allowed by the CORS check. |
| `BUNQUEUE_MCP_CONFIRM` | `destructive` requires explicit confirmation for destructive tools. |
| `BUNQUEUE_MCP_WORKFLOW_DB` | Workflow Engine SQLite store. Registers the workflow tools. |
| `BUNQUEUE_MCP_WORKFLOW_POSTGRES_URL` | PostgreSQL Workflow Engine store, used instead of `BUNQUEUE_MCP_WORKFLOW_DB`. Pair it with `BUNQUEUE_MCP_WORKFLOW_POSTGRES_NAMESPACE`. |
| `BUNQUEUE_MCP_ALLOW_PRIVATE_URLS` | `true` lets HTTP handlers call loopback and private addresses. They are blocked by default. |
| `BUNQUEUE_MCP_PROFILE` | `agent` enables compact agent defaults, including `BUNQUEUE_MCP_TOOLSETS=dynamic`. |

## What it exposes

The default inventory is 79 tools in 12 categories. Every default tool name starts with `bunqueue_`; the table drops the prefix.

| Category | Count | Examples |
| --- | --- | --- |
| **Jobs** | 13 | `add_job`, `add_jobs_bulk`, `get_job`, `get_job_state`, `get_job_result`, `wait_for_job`, `observe_job`, `update_progress` |
| **Job management** | 7 | `cancel_job`, `promote_job`, `update_job_data`, `change_job_priority`, `move_to_delayed`, `discard_job`, `change_delay` |
| **Consumption** | 8 | `pull_job`, `pull_job_batch`, `ack_job`, `ack_job_batch`, `fail_job`, `job_heartbeat`, `extend_lock` |
| **Queues** | 12 | `list_queues`, `count_jobs`, `get_jobs`, `get_job_counts`, `pause_queue`, `resume_queue`, `drain_queue`, `obliterate_queue`, `clean_queue`, `get_counts_per_priority`, `list_jobs_page` |
| **Dead letter queue** | 5 | `get_dlq`, `get_dlq_stats`, `retry_dlq`, `purge_dlq`, `retry_completed` |
| **Cron** | 4 | `add_cron`, `list_crons`, `get_cron`, `delete_cron` |
| **Flows** | 5 | `add_flow`, `add_flow_chain`, `add_flow_bulk_then`, `get_flow`, `get_children_values` |
| **Rate limits** | 5 | `set_rate_limit`, `clear_rate_limit`, `set_concurrency`, `clear_concurrency`, `get_queue_limits` |
| **Webhooks** | 4 | `add_webhook`, `remove_webhook`, `list_webhooks`, `set_webhook_enabled` |
| **Workers** | 4 | `register_worker`, `unregister_worker`, `worker_heartbeat`, `list_workers` |
| **Handlers** | 3 | `register_handler`, `unregister_handler`, `list_handlers` |
| **Monitoring** | 9 | `get_stats`, `get_queue_stats`, `get_storage_status`, `get_per_queue_stats`, `get_memory_stats`, `get_prometheus_metrics`, `compact_memory`, `diagnose_queue`, `get_capabilities` |

Beyond the default tools:

- **Workflow tools** (with `BUNQUEUE_MCP_WORKFLOW_DB`): `bunqueue_list_workflow_executions`, `bunqueue_get_workflow_execution`, `bunqueue_signal_workflow`.
- **Dynamic toolset** (with `BUNQUEUE_MCP_PROFILE=agent` or `BUNQUEUE_MCP_TOOLSETS=dynamic`): `bunqueue_enable_toolsets`, `bunqueue_call_tool`, and `bunqueue_find_tools` for on-demand tool discovery.
- **5 static resources:** `bunqueue://queues`, `bunqueue://stats`, `bunqueue://workers`, `bunqueue://crons`, `bunqueue://webhooks`.
- **2 resource templates:** `bunqueue://queue/{queue}`, `bunqueue://queue/{queue}/jobs/{state}/{offset}/{limit}`.
- **3 prompts:** `bunqueue_debug_queue`, `bunqueue_health_report`, `bunqueue_incident_response`.

## Limits

::: warning MCP mutations bypass the dashboard's flow-safety gates
The upstream tool set exposes `cancel_job`, `discard_job`, `drain_queue`, `obliterate_queue`, `retry_dlq`, `purge_dlq`, and `retry_completed` without atomic reverse-dependency or job-generation preconditions. Set `BUNQUEUE_MCP_CONFIRM=destructive` to require explicit confirmation, and grant write access only after you verify that your queues are not flow-linked.
:::

- **Separate process.** `bunqueue-mcp` talks directly to SQLite (`DATA_PATH`) or to Bunqueue TCP (`:6789`), never through the dashboard's control agent.
- **Explicit credentials.** A separate process cannot read the tokens you enter in the dashboard. Pass `BUNQUEUE_TOKEN` in its environment when the broker requires authentication.

## Related

- [Workflow Engine](/guide/workflows): the Workflow SQLite database used with `BUNQUEUE_MCP_WORKFLOW_DB`.
- [Job Flows](/guide/flows): the dependency trees that destructive queue or job mutations can break.
- [Diagnostics](/guide/diagnostics): CLI and HTTP server diagnostics.
