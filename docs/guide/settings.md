---
title: Settings
description: Manage connection profiles for each Bunqueue server and control agent, test them before saving, and set theme, time zone, and refresh interval.
---

# Settings

Pair each Bunqueue HTTP API with its control agent in a named profile, test the connection before you save, and set the dashboard theme, clock, and refresh interval.

**Route:** `/settings` · **Needs:** Bunqueue HTTP API, Control agent · **Keys:** `⌘K` or `Ctrl+K` switch node or theme

![Settings screen with fleet connections, theme, and refresh interval](../screenshots/settings.png)

## What you can do

### Add, test, and save a profile

1. Click **Add node**, or pick an existing profile in **Active node**.
2. Enter the node name, **Server URL**, **Control agent URL**, and optional tokens.
3. Click **Test connection** to check the server, then **Test agent** to check its agent.
4. Click **Save**. The full draft is validated and committed in one step.

A new node is only a draft until you save it: every page keeps using the active node, and **Cancel** discards the draft. **Save** adds the node and makes it active.

Both tests use the unsaved form values, time out after 10 seconds, and validate the full response shape. A test is cancelled when you edit the draft, switch profile, or leave the page. When nothing answers at the URL, the result names the address and asks you to check that the server or agent is running and the URL is correct.

### Other tasks

| Task | How |
| --- | --- |
| Switch the active node | Pick it in **Active node**, the sidebar footer, or the Command Palette (**Switch node**). The mobile top bar pill opens this screen. |
| Remove a profile | Select it and click **Remove**. The last remaining profile cannot be removed. |
| Change the theme | Pick **Cyber**, **Dark**, or **Light**. Also in the sidebar theme switcher, the top bar `[cyber]` chip (cycles themes), and the Command Palette (**Theme: …**). |
| Set up a PostgreSQL fleet | Create one profile per broker, each with its own agent URL, then open [Fleet](/guide/fleet). All brokers must share `BUNQUEUE_POSTGRES_URL` and `BUNQUEUE_POSTGRES_NAMESPACE`. |

Switching the active profile changes the server URL, agent URL, and both tokens in a single state transition. Every poller, event stream, Flow, Workflow, and Queue adapter, Database and S3 call, Benchmark run, and Alert poll follows the new profile. Requests still in flight for the previous node are aborted or discarded, so rows from one broker never change another.

Fleet probes inactive profiles with their own credentials and leaves your active selection alone.

## What you see

Two cards: **Bunqueue fleet connections** and **Appearance & refresh**.

| Control | Purpose |
| --- | --- |
| **Active node** | The profile that drives every dashboard page. |
| **Node name** | Display label, up to 64 characters, for example `broker-eu-1`. |
| **Server URL** | Bunqueue HTTP API base URL, such as `/api` or `https://broker-1.example/api`. |
| **Control agent URL** | Paired control agent base URL, such as `/agent` or `https://broker-1.example/agent`. |
| **Bearer token (optional)** | The server's `AUTH_TOKENS` credential for this profile. Memory only. |
| **Agent token (optional)** | `AGENT_TOKEN` for this profile's agent. Memory only, never sent to Bunqueue. |
| **Theme** | **Cyber** (default, neon terminal), **Dark** (calm graphite, softer colors), or **Light** (paper). Every theme keeps text at WCAG AA contrast or better. |
| **Time zone** | **Local** (default, labelled with its IANA name) or **UTC**, which matches server logs and on-call tooling. The status bar names the active clock. |
| **Refresh interval** | Global polling cadence: 1, 2, 3 (default), 5, or 10 seconds. |

### Server-managed nodes

Brokers listed in the server's `DASHBOARD_BROKERS` appear in **Active node** with a `(server)` suffix. The dashboard server proxies them, so their URLs are read-only and **Remove** is disabled. See [Audit & Read-only](/guide/audit#server-managed-brokers).

## API calls

| Action | Request |
| --- | --- |
| **Test connection** | `GET /health` on the draft **Server URL**, with the draft bearer token |
| **Test agent** | `GET /control/status` on the draft **Control agent URL**, with the draft agent token |

Both tests run only when you click them. Other screens follow **Refresh interval** and pause while the tab is hidden or after an HTTP `401`, until credentials change or you retry. Some timers are fixed: Fleet every 10 s, Alerts every 15 s, live throughput and benchmark server counts every 1 s.

## Limits

- **32 profiles.** **Add node** is disabled once 32 profiles exist.
- **Strict URLs.** Tokens are attached only to canonical targets. **Save** rejects non-HTTP(S) schemes, embedded credentials (`user:pass@`), protocol-relative URLs (`//...`), query strings, and fragments. Relative mount paths such as `/api` and `/agent` are allowed.
- **Tokens stay in memory.** Bearer and agent tokens live in module memory, isolated per profile, and are erased on reload or tab close. Profile names, canonical URLs, the active profile id, theme, time zone, and refresh interval persist in browser storage.
- **Blocked storage.** If browser storage is unavailable or full, edits still apply in memory and Settings reports that changes were saved for the current session only.
- **Restricted connections.** When the server lets the browser connect only through itself, **Add node** is disabled and **Save** rejects a URL on another origin. An administrator adds brokers with `DASHBOARD_BROKERS`.
- **Old saved settings.** Browser storage entries from schema v1 to v3 are migrated to schema v4 on load and rewritten without legacy token fields or unsafe URL authorities.
- **CSV exports ignore the clock setting.** They always use ISO-8601 UTC.

## Related

- [Fleet](/guide/fleet): monitor and operate several PostgreSQL-backed profiles together.
- [Server Control](/guide/server): manage the active node's Bunqueue process and environment variables.
- [Control Agent](/agent): secure the agent with `AGENT_TOKEN` and proxy headers.
- [Quickstart](/quickstart): first local setup and default ports.
