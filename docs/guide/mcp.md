---
title: MCP Server
description: Connect Bunqueue to AI agents over stdio or Streamable HTTP with 79 default tools, 5 static resources, 2 resource templates, 3 prompts, and opt-in workflow and dynamic toolsets.
---

# MCP Server

Connect AI agents (Claude Desktop, Claude Code, and other MCP clients) to Bunqueue through the `bunqueue-mcp` Model Context Protocol server over **stdio** or **Streamable HTTP**.

**Route:** `/mcp` (setup and capability reference; `bunqueue-mcp` runs as a separate process, so this page is not a live monitor)

## Install the runtime

Install `bunqueue` and its optional peer dependency `@modelcontextprotocol/sdk` in a dedicated directory (`bun` must be on your MCP client's `PATH`):

```bash
mkdir bunqueue-mcp-runtime
cd bunqueue-mcp-runtime
bun add bunqueue @modelcontextprotocol/sdk
```

Verify package wiring, transport settings, and broker connectivity in JSON before attaching an agent:

```bash
bun /absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp --doctor --json
```

## Transports & connection modes

The `/mcp` screen provides tabs for **stdio** and **Streamable HTTP** with copyable configuration snippets.

### 1. stdio (default)

Launched directly by the MCP client. Use **Embedded** mode (direct SQLite via `DATA_PATH`) or **TCP** mode (remote Bunqueue TCP port `6789`, separate from HTTP `:6790`):

```json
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

```json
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

Add the JSON to `claude_desktop_config.json` for Claude Desktop, or register it in Claude Code:

```bash
claude mcp add bunqueue -- bun /absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp
```

### 2. Streamable HTTP

Expose MCP over HTTP with `BUNQUEUE_MCP_TRANSPORT=http`:

```bash
BUNQUEUE_MCP_TRANSPORT=http \
BUNQUEUE_MCP_HTTP_TOKEN=your-http-token \
BUNQUEUE_MCP_CONFIRM=destructive \
  bun /absolute/path/bunqueue-mcp-runtime/node_modules/.bin/bunqueue-mcp
```

| Environment variable | Purpose |
| --- | --- |
| `BUNQUEUE_MCP_TRANSPORT=http` | Enables Streamable HTTP transport instead of `stdio`. |
| `BUNQUEUE_MCP_HTTP_HOST` / `PORT` / `PATH` | Bind host (`127.0.0.1`), port (`3333`), and URL path (`/mcp`). |
| `BUNQUEUE_MCP_HTTP_TOKEN` | Bearer token; required whenever binding a non-loopback host. |
| `BUNQUEUE_MCP_HTTP_ALLOWED_ORIGINS` | Allowed browser origins for CORS checks. |

## What it exposes

### 79 default tools across 12 categories

Every default tool name begins with `bunqueue_` (dropped below for brevity):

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

### Opt-in toolsets

- **Workflow tools (`BUNQUEUE_MCP_WORKFLOW_DB`):** point at the Workflow Engine SQLite store to expose `bunqueue_list_workflow_executions`, `bunqueue_get_workflow_execution`, and `bunqueue_signal_workflow`.
- **Dynamic toolset / Agent profile (`BUNQUEUE_MCP_PROFILE=agent` or `BUNQUEUE_MCP_TOOLSETS=dynamic`):** activates compact agent defaults with on-demand discovery via `bunqueue_enable_toolsets`, `bunqueue_call_tool`, and `bunqueue_find_tools`.

### Resources and prompts

- **5 static resources:** `bunqueue://queues`, `bunqueue://stats`, `bunqueue://workers`, `bunqueue://crons`, `bunqueue://webhooks`.
- **2 resource templates:** `bunqueue://queue/{queue}`, `bunqueue://queue/{queue}/jobs/{state}/{offset}/{limit}`.
- **3 prompts:** `bunqueue_debug_queue`, `bunqueue_health_report`, `bunqueue_incident_response`.

## Safety & limits

::: warning External MCP mutations bypass dashboard flow-safety gates
The upstream MCP tool set exposes `cancel_job`, `discard_job`, `drain_queue`, `obliterate_queue`, `retry_dlq`, `purge_dlq`, and `retry_completed` without atomic reverse-dependency or job-generation preconditions. Set `BUNQUEUE_MCP_CONFIRM=destructive` to require explicit confirmation for destructive tools, and grant write access only after verifying your queues are not flow-linked.
:::

- **Separate process boundary:** `bunqueue-mcp` talks directly to SQLite (`DATA_PATH`) or Bunqueue TCP (`:6789`), never through the dashboard control agent.
- **Explicit credentials:** pass `BUNQUEUE_TOKEN` directly when targeting an authenticated broker.

## Related pages

- [Workflow Engine](/guide/workflows): Workflow SQLite database used with `BUNQUEUE_MCP_WORKFLOW_DB`
- [Job Flows](/guide/flows): dependency trees affected by destructive queue or job mutations
- [Diagnostics](/guide/diagnostics): CLI and HTTP server diagnostics
