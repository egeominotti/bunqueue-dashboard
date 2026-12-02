---
title: Copilot (removed)
description: The in-dashboard AI Copilot has been removed to keep the dashboard lean and dependency-free. Use the MCP Server to connect AI agents instead.
---

# Copilot (removed)

The built-in AI Copilot and its AI SDK dependencies (`ai`, `@ai-sdk/*`, `zod`) have been removed from **bunqueue dashboard** to keep dependencies minimal and the build fast.

## Connect AI agents with MCP instead

Bunqueue ships a native Model Context Protocol server (`bunqueue-mcp`) that connects directly to Claude Desktop, Claude Code, and any MCP-compatible client over **stdio** or **Streamable HTTP**.

Open **[MCP Server](/guide/mcp)** (`/mcp`) for copy-ready install commands, transport configs, and safety controls (`BUNQUEUE_MCP_CONFIRM=destructive`).

## Related pages

- [MCP Server](/guide/mcp): connect Claude Desktop, Claude Code, and other MCP clients to Bunqueue
- [Known Issues](/known-issues): active fail-closed boundaries and upstream constraints
