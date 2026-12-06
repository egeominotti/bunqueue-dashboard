---
title: Settings
description: Manage up to 32 named Bunqueue server and control-agent profiles, memory-only credentials, Cyber/Dark/Light themes, and global polling intervals.
---

# Settings

Configure named connection profiles pairing each Bunqueue HTTP API with its control agent, test connections before saving, and set the dashboard theme, clock, and poll interval.

**Route:** `/settings`

![Settings](../screenshots/settings.png)

## What you see

The screen has two cards side by side: **Bunqueue fleet connections** on the left and **Appearance & refresh** on the right.

| Control | Purpose |
| --- | --- |
| **Active node** | Selects which profile drives every dashboard page. Also accessible from the sidebar footer, `⌘K` / `Ctrl+K` (**Switch node**), and the mobile topbar active-node pill. |
| **Add node / Remove** | Creates up to **32** named profiles or deletes the selected one (the last remaining profile cannot be deleted). |
| **Node name** | Display label for the node (up to 64 characters, for example `broker-eu-1`). |
| **Server URL** | Bunqueue HTTP API base URL (such as `/api` or `https://broker-1.example/api`). |
| **Control agent URL** | Paired control agent base URL (such as `/agent` or `https://broker-1.example/agent`). |
| **Bearer token** | Optional server `AUTH_TOKENS` credential for this profile (memory-only). |
| **Agent token** | Optional `AGENT_TOKEN` for this profile's control agent (memory-only; never sent to Bunqueue). |
| **Theme** | Switches immediately between **Cyber** (default neon terminal), **Dark** (calm graphite with softer colors), and **Light** (paper). Also available from the sidebar theme switcher, the topbar `[cyber]` chip (cycles themes), and `⌘K` / `Ctrl+K` (**Theme: …**). Every theme keeps text at WCAG AA contrast or better. |
| **Time zone** | Shows every timestamp in your browser's zone (**Local**, the default, labelled with its IANA name) or in **UTC**, which matches server logs and on-call tooling. The status bar names the active clock. CSV exports always use ISO-8601 UTC. |
| **Refresh interval** | Global polling cadence: **1**, **2**, **3** (default), **5**, or **10** seconds. |

## What you can do

### Add, test, and save a profile

1. Click **Add node** (or pick an existing profile in **Active node**) and enter the node name, Server URL, Control agent URL, and optional tokens.
2. Click **Test connection** to probe `GET /health` or **Test agent** to probe `GET /control/status`. Both use the unsaved fields in the form, enforce a 10-second timeout, validate the full response shape, and cancel if you edit the draft, switch profiles, or leave the page.
3. Click **Save** to validate and commit the full draft atomically.

### Switch nodes atomically

Switching the active profile updates the server URL, agent URL, and both token scopes in a single state transition. Every active poller, SSE stream, Flow/Workflow/Queue adapter, Database/S3 call, Benchmark run, and Alert poll follows the new profile; in-flight requests from the previous node are aborted or discarded so rows from one broker never mutate another.

### Configure a PostgreSQL multi-broker fleet

Create one profile per broker and pair each Bunqueue API URL with its own control agent URL. Point all brokers at the same `BUNQUEUE_POSTGRES_URL` and `BUNQUEUE_POSTGRES_NAMESPACE`, then open [Fleet](/guide/fleet). Fleet probes inactive profiles directly with their own credentials without changing your active dashboard selection.

## Controls, options & behavior

- **Polling rules:** standard pages follow the selected refresh interval and automatically pause while the browser tab is hidden or after an HTTP 401 response (until credentials change or you manually retry). Feature-specific timers remain independent: Fleet polls every 10 s, Alerts every 15 s, and live throughput / benchmark server counts every 1 s.
- **Schema v4 migration:** older browser storage entries (v1-v3) are sanitized automatically into schema v4 and rewritten without legacy token fields or unsafe URL authorities.

## Safety & limits

- **Strict URL validation:** **Save** rejects non-HTTP(S) schemes, URLs containing embedded credentials (`user:pass@`), protocol-relative URLs (`//...`), query strings, and fragments. Relative mount paths such as `/api` and `/agent` are allowed.
- **Memory-only secrets:** Bearer tokens and Agent tokens live strictly in module memory, isolated per profile, and are erased on reload or tab close. Profile names, canonical URLs, active profile ID, theme, time zone, and refresh interval persist in browser storage.
- **Blocked-storage fallback:** if browser storage is unavailable or full, live edits still apply in memory and Settings reports that changes were saved for the current session only.

## Related pages

- [Fleet](/guide/fleet): monitor and operate multiple PostgreSQL-backed profiles together
- [Server Control](/guide/server): manage the active node's Bunqueue process and env vars
- [Control Agent](/agent): securing the agent with `AGENT_TOKEN` and proxy headers
- [Quickstart](/quickstart): initial local setup and default ports
