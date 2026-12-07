---
title: Copilot (removed)
description: Connect AI agents through the MCP Server instead of the in-dashboard AI Copilot, which was removed to keep dependencies minimal.
---

# Copilot (removed)

The built-in AI Copilot is no longer part of the dashboard. It was removed together with its AI SDK dependencies (`ai`, `@ai-sdk/*`, `zod`) to keep dependencies minimal and the build fast.

## Use MCP instead

Bunqueue ships a Model Context Protocol server, `bunqueue-mcp`. It connects Claude Desktop, Claude Code, and any MCP-compatible client to Bunqueue over **stdio** or **Streamable HTTP**.

Open [MCP Server](/guide/mcp) (`/mcp` in the dashboard) for install commands, transport configs, and safety controls such as `BUNQUEUE_MCP_CONFIRM=destructive`.

## Related

- [MCP Server](/guide/mcp): connect Claude Desktop, Claude Code, and other MCP clients to Bunqueue.
- [Known Issues](/known-issues): active fail-closed boundaries and upstream constraints.
