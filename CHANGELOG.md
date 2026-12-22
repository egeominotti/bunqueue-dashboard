# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
The version is owned by `package.json` (starting at `0.0.1`) and bumped on every
push to `main`; `.github/workflows/release.yml` tags and publishes `v<version>`
to match.

**Process (see `CLAUDE.md`):** before every push to `main`, record changes under
`## [Unreleased]` and bump `package.json`'s `version`. For every version, rename
`[Unreleased]` to the bumped version and start a fresh empty `[Unreleased]`. The
release workflow publishes the matching version section (or `[Unreleased]`) as
the GitHub Release body.

## [Unreleased]

## [1.8.0] - 2026-12-22

### Added

- **Overview says first whether all is well.** It opens with **Everything is working**, or with the list of what needs attention: a full disk, a server that stopped answering, failed jobs, jobs waiting with no worker, paused queues with jobs in them, and alerts that are firing. Each line opens the page where you can act on it.

### Changed

- **Shorter menu:** 12 main entries instead of 36. Related pages are listed under the entry they belong to, for example Dead Letter Queue under Failures. No page was removed and every address still works. The command palette still finds them all.
- **Larger text:** nothing is smaller than 12 px, where most text on a phone used to be 10 or 11 px. The interface now follows the text size set in your browser.
- **Plain words in the Overview totals:** Waiting, Delayed, Failed and Workers instead of Wait, Delay, DLQ and W.
- **Jobs on a phone:** the status of each job is visible without scrolling sideways.

### Fixed

- **Cut labels:** card titles and values in Queue Control, Queue detail, Benchmark and Server wrap instead of ending in dots.
- **Sideways scrolling on phones** in Diagnostics and the workflow Archive.

## [1.7.0] - 2026-12-22

### Added

- **One command and it works:** `bunqueue-dashboard` now starts the Bunqueue it contains when none is running, waits until it answers, and prints the dashboard address, the worker address and the data file. It does so in a terminal without `--url`; services and scripts opt in with `--start`, and `--attach` turns it off. It never starts a second server when a port is taken.
- **New first screen:** when Bunqueue is not running, pages offer **Start Bunqueue** and **Connect to a server** instead of a red error.
- **`bunqueue-dashboard update`:** downloads the latest release, checks its SHA-256 and replaces the program in one step. If anything fails, the installed program stays as it was.
- **New installer:** progress bar, compressed and verified download, automatic `PATH` setup, and the dashboard opens at the end. It skips the download when the program is current. New options `--no-modify-path` and `--no-start`; `--uninstall` also removes the `PATH` line and keeps your data. The Windows installer does the same.

### Changed

- **The default launch command is `builtin`:** it runs the Bunqueue that ships with the dashboard instead of `bunx bunqueue`, so nothing is downloaded and the native program no longer needs Bun. **It accepts connections from this computer only.** If workers on other machines connect to a Bunqueue started by the dashboard, add `HOST=0.0.0.0` to its extra environment variables. Saved launch commands keep working as written.
- **Settings and data live in `~/.bunqueue-dashboard`** whatever folder you start from. Files an earlier version created in the launch folder stay in use.
- **Smaller and faster native program:** it is compiled ahead of time. On an Apple silicon Mac the dashboard answers in 11 ms instead of 37, Bunqueue in 14 ms instead of 44, and the program takes 78 MB on disk instead of 143 (82 to 98 MB on other systems). The installer downloads 24 MB on Apple silicon, 28 MB on Intel Macs, 32 to 35 MB on Linux (about 46 MB without `xz`) and 49 MB on Windows. CPU-bound steps in your own workflow module run slower there; see the Workflows guide.
- **Faster pages over a network:** the native program and `bunx` now send the web files compressed and let browsers keep them, as the Docker image already did. The first visit downloads 246 KB instead of 594, and later visits 8 KB. An update is still picked up at once.
- **Shorter README and quickstart.**

### Fixed

- **Workflow modules in the native program:** a module that imports a package, such as `bunqueue/workflow`, failed with `Cannot find package`. It now loads.
- **Pulled back to the previous page:** leaving Workflows, Flows, Jobs, Failures, Search, DLQ or the Job Inspector while the next page was still loading could return you to the page you had just left.
- **Connection dot after a start:** it turns green within 2 seconds instead of up to 15.

### Removed

- **`msgpackr`:** `bunqueue` is the only runtime dependency. Workflow data written before Bunqueue 2.9.28 is still readable. The npm package no longer contains the build manifest and the social image.

### Tests

- Every native program is installed, updated, uninstalled and started from an empty home folder, and runs a user workflow, on Linux, macOS and Windows before a release.

## [1.6.9] - 2026-12-22

### Fixed

- **Every change refused by Bunqueue 2.10.1 and later:** since that release Bunqueue answers `403 Forbidden: origin not allowed` to a change whose browser `Origin` is neither its own host nor in `CORS_ALLOW_ORIGIN`. The dashboard proxies rewrite `Host` but forwarded `Origin`, so pages kept loading while adding jobs, pausing queues, saving crons, registering webhooks and running benchmarks all failed. The all-in-one server now drops the `Origin` it has already checked. The Docker image and `bun start` drop it only when it equals the requested host, so a page on another site is still refused.
- **Storage card showed the last checkpoint as the last write:** on a busy server SQLite writes go to the WAL, so Server Control could report `written 1m ago` while jobs were being saved every second. It now shows the latest write to the database or its WAL. The restore check still compares the main file.

### Changed

- **Bunqueue 2.10.2:** the managed server, the SDK bridges and the MCP install command use Bunqueue `2.10.2`.
- **Bun 1.5.0:** development, CI and the Docker build use Bun `1.5.0`, the version Bunqueue is built with. The package still runs on Bun `1.4.0` or later.
- **Refused origin explained:** when another proxy causes the same refusal, the error names the origin to add to `CORS_ALLOW_ORIGIN`. **Test connection** mentions the same setting when the broker is on another origin.
- **Webhook secret:** the form refuses a secret longer than 1024 characters, the limit Bunqueue now enforces.
- **Server Control presets:** added `TRUST_PROXY_HOPS`, `TCP_MAX_CONNECTIONS` and `TCP_AUTH_TIMEOUT_MS`.
- **MCP over HTTP:** the command builder can add `BUNQUEUE_MCP_ALLOW_PRIVATE_URLS=true`. Bunqueue now blocks HTTP handlers from calling loopback and private addresses by default.
- **Linting with Bun:** `bun run lint` uses the native `bun lint` with the same rules. `oxlint` and `oxlint-tsgolint` are removed.
- **Dependencies updated:** Vite `8.4.5`, React Router `8.5.5`, Zustand `5.1.1`, Playwright `1.66.1`, the MCP SDK `1.32.3` and Mermaid `13` for the documentation diagrams.

### Tests

- The proxy is tested against the installed Bunqueue with browser headers, and the Docker workflow sends real changes through the image to the pinned Bunqueue container.

## [1.6.8] - 2026-12-17

### Fixed

- **Settings:** when nothing answers at the URL, **Test connection** and **Test agent** now name the address and say what to check, instead of the browser's raw `Failed to fetch`.

## [1.6.7] - 2026-12-17

### Fixed

- **S3 Backup without S3 settings:** opening the page no longer logs a failed request in the browser console. When the only problem is missing required `S3_*` settings, the agent answers `GET /backup/status` and `GET /backup/list` with HTTP `200` and `{ ok: false, error }` instead of HTTP `400`. The page shows the same setup notice, and **Backup now** still fails with HTTP `400`. Attach mode keeps HTTP `409`.

## [1.6.6] - 2026-12-17

### Fixed

- **S3 Backup without S3 settings:** the page no longer repeats two failing agent requests every 15 seconds, which filled the browser console with `400 (Bad Request)` errors for as long as it stayed open. When the status already says that S3 is not set up, or that the dashboard runs with `--attach`, the panel skips the object listing and checks again once an hour. **Refresh** and **Apply configuration** check at once.

## [1.6.5] - 2026-12-17

### Fixed

- **Settings, Add node:** the button no longer switches the whole dashboard to a placeholder node at `http://localhost:6790` before you fill in the form. It opens a draft: every page keeps using the active node, **Cancel** discards the draft, and **Save** adds the node and makes it active. Before, leaving the page without saving left an unconfigured node active and offline.

## [1.6.4] - 2026-12-17

### Changed

- **README:** rewritten around one path: run it, connect it, then go further. Install alternatives sit in a collapsed section, and the full flag and variable reference stays in the Configuration docs. It is about half as long.
- **Broker offline:** when Bunqueue does not answer, pages say `Can't reach Bunqueue` instead of `Something went wrong`, and link to **Control › Server** and **Settings**. The proxy names the cause in plain words, such as `bunqueue unreachable at http://127.0.0.1:6790 (connection refused)`, instead of the runtime's `ECONNREFUSED: Unable to connect. Is the computer able to access the url?`.
- **Jobs Explorer offline:** one banner with one **Retry** replaces the two banners that repeated the same cause for the queue list and the totals.
- **Empty broker:** Overview, Queues, and Jobs explain that a queue appears with its first job and link to **Add Job**. Jobs no longer asks to `Select a queue` when there is none.
- **S3 Backup:** a server without S3 settings shows which variables are missing and how to apply them, instead of a red `S3 configuration invalid` error, and **Backup now** stays disabled until S3 is set up. In attach mode the panel explains why live backups are unavailable and disables the actions the agent refuses.
- **Attach mode on other ports:** the error for a Bunqueue on non-default ports now says to set `HTTP_PORT` and `TCP_PORT`, and the Configuration and Troubleshooting docs say so too. They previously stated that these variables had no effect with `--attach`. Relay now mentions that it is unavailable with `--attach`.
- **Jobs Explorer on phones:** the queue picker takes a full row, so the state and sort menus no longer cut their labels (`Newest firs`).

### Fixed

- **Mobile top bar:** the active node dot was always green, even with the broker offline. It now shows the same health as the sidebar badge, from the same poll.
- **Overview Heap bar:** it no longer shows a red pressure warning on a healthy broker. Bun reports a heap total that is not a capacity limit and can be lower than the heap in use (`26/9M`), so the bar now shows the heap as a share of resident memory, in a neutral colour.

## [1.6.3] - 2026-12-17

### Fixed

- **Queue Control rate limit:** an untouched form no longer shows "Limit and window are required". The window now starts filled in, so the message waits until a field is edited.
- **Benchmark result:** a finished run shows its average push and done rates, labelled as averages, instead of a live rate of `0` next to the Summary averages.
- **Metric history chart:** completed buckets use the success colour, so they stay distinct from terminal failures in the Light and Cyber themes, where the accent and danger colours look alike.
- **Classic queue page:** empty limit fields no longer use numbers such as `100` or `3600000` as placeholders that read like values while the action stays disabled.
- **Job Flows:** the node and edge summary reads `1 edge` and `1 node` in the singular.
- **Classic Cron page:** a schedule past its end date reads `Ended` instead of `01/01/1970`, and an unknown next run reads `—`, as on the Cron page.
- **Classic Overview, Jobs, Usage and Metrics:** completed, failed, pushed and pulled totals are labelled `since restart`. They are the broker's cumulative counters, so `Failed 0` next to a non-empty DLQ no longer reads as a contradiction.

## [1.6.2] - 2026-12-17

### Fixed

- **Alerts "Since":** a triggered alert kept showing `0s ago` while its breach stayed unchanged, because the page re-rendered only when the breach list changed. The cell now keeps counting, with the exact time on hover.
- **Rate-limit window:** Queue Control and the classic queue page showed `60000` as a placeholder in **Window (ms)**, so a policy with only a limit was refused with "Limit and window are required". The field now starts with a real `60000`.
- **Workflow Archive:** the **Outcome** filter offers **Cancelled**, so archived cancelled runs can be isolated.
- **Workflow Compensation:** the subtitle names what the page lists, sagas whose compensation is running or stuck, instead of promising completed and skipped outcomes it never shows.
- **S3 backups:** when the object listing fails (for example without S3 credentials), the list says it could not be listed instead of `No backup objects returned`, which read as an empty bucket.
- **Database query runner:** a `PRAGMA name = value` assignment is refused up front as a write. SQLite already refused it on the read-only connection, but reported `disk I/O error` or `database is locked`.

## [1.6.1] - 2026-12-17

### Fixed

- **Benchmark under the server rate limit:** an HTTP `429` from the broker now stops the run and says how to avoid it (fewer producers or workers, larger batches, or a higher `RATE_LIMIT_MAX_REQUESTS`). Before, a run kept sending refused requests, starved the dashboard of its share of the same per-IP limit, and filled the agent audit window with refusals.
- **Benchmark banners:** a verified **Clean queue** clears the "queue is not empty" preflight error, and a new run clears the previous clean receipt.
- **Backoff strategy without a delay:** Add Job and the Cron spawned-job options send `{ type, delay: 1000 }`, the server default, instead of rejecting the form. The Add Job hint names the default.
- **Clone job:** a clone keeps `lifo` and `durable`, and a source whose `backoffConfig` has no `delay` clones with its effective delay.
- **Queue Control groups:** pausing, resuming, or changing a group re-reads the listed group page, so its status is never stale.
- **Group readback:** a pending job whose delay was changed made **Read group** fail with `Malformed Queue group response`, because Bunqueue keeps fractional milliseconds (`70981.44`) and the parser required an integer. It now accepts any finite non-negative delay and shows it rounded.
- **Concurrency receipt:** an expiring override receipt states when it was applied and when it reverts, as ISO timestamps.
- **Metrics and Usage error rate:** **Completed**, **Failed**, and the error rate count jobs processed since the server started (`totalCompleted`, `totalFailed`). They used retained rows, so `removeOnComplete` inflated the rate (25% with no real failure). Usage labels its **Completed** and **Failed** cards as retained jobs and lists **Jobs completed** and **Jobs failed** since restart.
- **Workflows:**
  - **Open executions** on the Overview counts running, waiting, compensating, and stuck executions; the active store also keeps terminal rows.
  - Counts read `1 execution`, and empty Waiting, Compensation, and Archive pages name only the filters those pages offer.
  - Archive and cleanup confirmations read `completed, failed and cancelled workflows of any age`.
  - History keeps a step's start before its outcome when both share a timestamp.
  - A timed `waitFor` shows **Waiting for signal** and reads as `Wait for signal "approved"` instead of the engine record `__waitFor:approved`, which no longer counts toward step progress.
  - A cancelled execution shows **Cancel reason** instead of **Failure**, and the duplicate status badge beside the definition hash is gone.
- **Server env presets:** add `BUNQUEUE_WORKFLOW_MODULE`, `BUNQUEUE_WORKFLOW_QUEUE_NAME`, and `BUNQUEUE_WORKFLOW_CONCURRENCY`.
- **Scroll position:** changing filters, tabs, or pages keeps your place; only a new route scrolls to the top. The main column contains its absolutely positioned descendants, so they never extend the page height.
- **Global search:** a minimum priority typed right before a text search commits is no longer dropped.
- **Tables:** long queue names in the Overview queue table truncate (full name on hover) instead of pushing the counts off-screen. Global search and the DLQ table keep profile, queue, and job names on one line with an ellipsis, and Global search keeps job IDs whole instead of breaking them over four lines. A long DLQ **Top Reason** wraps.
- **Job Inspector:** the grouped priority field reads **Group priority**, and **Wait** reports `Not finished within the 15s wait.` instead of claiming the job is in progress.

### Known upstream limits

- Bunqueue keeps webhooks in memory, so they are gone after a broker restart.
- An untimed `waitFor` persists no event name, so the awaited signal shows only for timed waits.
- The agent audit records every mutating request, benchmark traffic included.

## [1.6.0] - 2026-12-17

### Added

- **Job group browser (Bunqueue `2.10.0` group admin):** Queue Control → **Queue SDK operations** → **Groups** lists every group with pending jobs and its status (`waiting`, `limited`, `maxed`, `paused`), with a count per status, status filters, paging (`25` per page), and **Inspect** to load a group. The agent adds `GET /queue-operations/:q/group-list?target=&status=&start=&end=` (`getGroupsCount`, `getGroupsCountByStatus`, `getGroups` / `getGroupsByStatus`, at most `100` groups per page). **Read group** now shows the group **Status** and its **Stored meta** (`getGroupStatus`, `getGroupMeta`). Demo mode seeds groups in every status.
- **Expiring concurrency (`ttlSeconds`):** the queue **Concurrency policy** card (Queue Control and queue detail) adds **Permanent** / **Expires after** with **TTL (s)**, sent as `PUT /queues/:q/concurrency { concurrency, ttlSeconds }`. Group concurrency accepts an optional **Concurrency TTL (s)**. The confirmation and receipt state when the override reverts, because Bunqueue does not expose the expiry for readback.
- **Relay inspector (`/relay`):** a read-only view of Bunqueue Relay namespaces, nodes (lease, heartbeat, backlog, dropped, connections), subscriptions (filter by node or pattern), patterns, and retained messages (`1,024`-character preview). The agent serves `GET /relay` and `GET /relay/:ns/{counts,nodes,subscriptions,patterns,retained,connections}` over raw `RelayGet*` TCP commands, so inspecting never registers a Relay node, publishes, deletes, or sweeps. Demo mode includes sample namespaces.
- **Job Inspector, Bunqueue `2.10.0` fields:** **Attempts started** (`attemptsStarted`, broker claims), a **Deferred failure** note when the SDK set `deferredFailure`, and a **Checkpoint result** card for unfinished or failed jobs whose `returnvalue` carries the latest durable Observable checkpoint. On an `active` job, **Refresh checkpoint** reloads it.
- **Cron Manager, scheduler windows:** schedules created with the `JobScheduler` SDK show their `startDate` / `endDate` window and `schedulerKey`, and **Next Run** reads **Ended** once a schedule is past its `endDate`. Demo mode includes an ended scheduler.

### Changed

- **Bunqueue `2.10.0`:** pin `bunqueue` to `2.10.0`; SQLite upgrade validation now asserts schema `41` (`jobs.checkpoint_result`, `queue_state` / `group_state.concurrency_expires_at`, and the `relay_*` tables) and PostgreSQL fleet validation asserts schema `31`.
- **Connection label:** the sidebar, status bar, and Overview header name the address the browser actually uses. A relative server URL (`/api`, or `/<base>/api`) now reads `<host>/api` instead of a hardcoded `localhost:6790`, which was wrong whenever the proxy targeted another broker.
- **Queue Control copy:** the rate-limit and concurrency cards point to **Queue SDK operations below** when they render inside Queue Control, and the group readback labels the rate-limit TTL as **Rate-limit TTL** so it is not confused with an expiring concurrency.

### Fixed

- **Add Job:** the `dedup.keepLastIfActive` toggle label no longer overflows its column and scrolls the page sideways at common laptop widths.
- **Rate-limit and concurrency forms:** the TTL fields no longer drop below their row when the TTL is unused; **Not sent** now shows as the disabled field's placeholder.

### Known upstream limits

- `POST /crons` does not forward `startDate`, `endDate`, or `schedulerKey`, so the cron form cannot set a window; set it with the SDK.
- HTTP `POST /queues/:q/jobs` does not forward `deferredFailure`.
- Completed-job requeue, DLQ retry, purge, and Obliterate stay disabled: `retryCompleted` still re-inserts flow children without rebuilding dependency registration, and Obliterate `force` is not forwarded over HTTP.

## [1.5.0] - 2026-12-16

### Added

- **Live job output streaming (`GET /jobs/:id/stream`):** Job Inspector now shows an on-demand **Job stream** panel (**Load stream**) that loads the initial `?mode=json` chunk snapshot and attaches a fetch-based SSE reader with `Last-Event-ID` resume while a job stream is open. The standalone `/api` and `/brokers/:id` proxy disables idle timeouts on `/jobs/:id/stream` SSE connections and allows `Last-Event-ID` on CORS preflights. Demo mode serves sample stream snapshots and live SSE chunks.
- **Newest-first job sorting (`#134`):** Jobs Explorer, Queue Detail, and Classic Jobs now pass `asc=false` so recent jobs appear first by default. Jobs Explorer adds a **Sort order** selector (**Newest first** / **Oldest first**), syncs `?sort=oldest` in the URL, and forwards the chosen sort direction to multi-page CSV exports.
- **Worker attribution (`#135`):** Job Inspector **Summary** now displays **Processed by** (`job.processedBy`) with a copy button, and expanded DLQ rows show `processed by <worker>` alongside the attempt count.
- **Bunqueue `2.9.32` enqueue, retry, dedup, and retention options:** Add Job, Bulk Add Jobs, Clone, Job Inspector **Summary**, and **Backoff schedule** now support job `weight` cost units, `backoff.jitter` (`0` to `1`) and custom backoff strategy names, `dedup.keepLastIfActive`, and structured `KeepJobs` retention (`boolean`, count integer `>= -1`, or `{ count?, age?, limit? }`) on `removeOnComplete` and `removeOnFail`. Cron Manager adds `dedup.keepLastIfActive` and `jobOptions.backoff.jitter`.

### Changed

- **Bunqueue `2.9.32` runtime, codecs, and schemas:** upgrade pinned `bunqueue` to `2.9.32`; add a native `v1` Workflow MessagePack decoder (`0xd4 0x76 0x01`) with lossless `RegExp` and `Error` (`cause`) support alongside legacy MessagePack blobs; route S3 backup execution through an isolated `--bq-backup` CLI submode compatible with code-split Bunqueue CLI bundles; and update SQLite upgrade validation to schema `39` (`completed_job_counts`, `queue_event_counts`) and PostgreSQL fleet validation to schema `28`.
- **Dependencies and CI workflows:** update `@playwright/test` to `1.66.0` (with `mcr.microsoft.com/playwright:v1.66.0-noble`), `vite` to `8.4.2`, `oxlint` to `1.97.0` (resolving all React Compiler diagnostics with zero warnings), `react-router` to `8.5.4`, `@vitejs/plugin-react` to `6.3.1`, `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` to `5.3.1`, `azure/setup-helm` to `v5`, `actions/setup-node` to `v7.2.0`, and `treosh/lighthouse-ci-action` to `v13`.

## [1.4.4] - 2026-12-07

### Fixed

- **Demo:** the Audit log page now shows sample changes, with the same filters, paging, and CSV export as a real agent. It used to show "Not found".
- **Add Job and Bulk Add:** the queue field says when its suggestions cover only the first `500` queues on the server.
- **Classic Logs:** states that search and filters cover the last `250` streamed events, as the current Logs screen already did.

### Changed

- **Docs:** the Audit log guide shows a real screenshot. `scripts/docs-screenshots.ts` accepts a list of screen names to capture only those.

## [1.4.3] - 2026-12-07

### Fixed

- **Audit log:** the agent now filters and pages the trail (`GET /agent/audit?limit=&offset=&outcome=&q=`), so the page reaches every retained entry, `50` per page, instead of only the newest `1000`. The filter searches the whole retained window, and **Export CSV** downloads every match.
- **Classic Jobs:** pages through every loaded job instead of showing only the newest `100`.
- **Job Flows, getFlow tree:** lists every node of the tree, `100` per page. It used to stop at `1000` rows without saying so.
- **Dead Letter Queue:** the queue cards page `20` at a time and open on the selected queue.
- **Global search and Failure diagnostics:** results page `25` at a time and error groups `10` at a time. A scan now keeps up to `5000` matches instead of `500`.
- **Alerts:** the triggered alerts table pages `25` at a time.
- **Queue detail:** the workers table pages `10` at a time.
- **Workers:** every quarantined registration is listed, `20` per page, instead of only the first `20`.

## [1.4.2] - 2026-12-07

### Changed

- **Documentation site rebuilt:** a new design based on the dashboard's own look, with its Cyber colors in dark mode and its Light colors in light mode, the same Inter and JetBrains Mono fonts. The home page opens with real screenshots of the eight numbered views, switched with the same `1` to `8` keys as the app.
- **Real screenshots everywhere:** every screen guide shows a current capture of its screen, taken in demo mode so it never contains a real broker's data. Click a screenshot to see it at full size. `bun run docs:screenshots` regenerates them and the social card.
- **Page tools:** every docs page shows a breadcrumb and a **Copy page** menu that copies the page as Markdown or opens it in Claude or ChatGPT. Each guide shows its route, requirements, and keys as a status bar.
- **Diagrams** follow the light and dark theme.

### Added

- **AI tools page** (`/ai`): how to give an assistant or coding agent the docs through `llms.txt`, `llms-full.txt`, a Markdown copy of each page, and the MCP server. `llms.txt` now starts with the facts agents get wrong most often: install commands, default ports, attach mode, token rules, and the actions the dashboard keeps disabled.
- **Search metadata:** every page has a canonical URL, social card tags, last-modified time, and schema.org data (software, article, breadcrumb, and FAQ on the home page).

### Removed

- **Unused files:** the old tour video, hero art, and feature icons of the docs site, the unreferenced `tsconfig.node.json`, and the planning documents of already shipped features under `docs/superpowers/`.

## [1.4.1] - 2026-12-07

### Changed

- **Documentation rewritten:** every page now follows one template per page type. Screen guides open with the route, what the screen needs, and its keys, then list what you can do, what you see, the API calls behind it, and its limits. Deployment pages run from prerequisites through steps to a check that it works. Long paragraphs became short sentences and tables.
- **New Configuration and Troubleshooting pages:** one page lists every CLI flag and environment variable with its default and range, and one maps each error message to its cause and fix.
- **Docs navigation:** the sidebar is grouped as Get Started, Deploy, the dashboard's own sections, Reference, and Contribute. The landing page, Quickstart, User Guide, and deployment pages are shorter.
- **README:** a three-step quick start, common setups with copyable commands, configuration tables, and a troubleshooting table.

### Fixed

- **Docs accuracy:** pages now match the code where they had drifted. Examples: the heap endpoint is `GET /heapstats`, the Workflow Engine cancel and health routes and the `cancelled` state are documented, monitoring templates scrape `GET /prometheus`, and Flow and Job IDs may contain `%` and `.`.

## [1.4.0] - 2026-12-06

### Added

- **Server-managed brokers:** `DASHBOARD_BROKERS=eu=http://bq-eu:6790,us=https://bq-us.example.com` proxies each broker at `/brokers/<id>/*` through the same gates as `/api`: origin check, the `BUNQUEUE_TOKEN` bearer for remote clients, the failed-token lockout, read-only mode, and the audit log (entries carry a `broker` field, a `broker` CSV column, and a `/brokers/<id>/...` request line). The browser learns them from `GET /-/config` and lists them in Settings › Bunqueue fleet connections as `(server)` nodes whose URLs cannot be edited or removed. Broker URLs never reach the browser. Ids are lowercase letters, digits and dashes (up to 32 characters, up to 32 brokers); invalid entries stop startup.
- **Restricted connections:** when the server manages brokers or runs read-only, its CSP adds `connect-src 'self'`, so the browser can reach Bunqueue only through the dashboard server and every request passes its token, read-only and audit checks. The fleet editor explains the mode, blocks cross-origin node URLs, and disables Add node. `DASHBOARD_ALLOW_DIRECT_BROKERS=1` (or `0`) overrides the default.
- **Health and metrics endpoints:** `/-/healthz` (liveness), `/-/readyz` (readiness, `503` while the server drains), and `/-/metrics` in Prometheus text format: requests by route family and status class, upstream latency histogram and errors per broker, changes by surface and outcome, token failures, lockouts, locked clients, read-only and draining gauges, build info, and process memory. Probes answer any `Host`, so kubelets can call them by pod IP. Metrics need `DASHBOARD_METRICS_TOKEN` as a bearer token (at least 16 characters); without one they are served only to loopback clients. All live under the base path.
- **Failed-token lockout:** a client that sends a wrong or missing `BUNQUEUE_TOKEN`, `AGENT_TOKEN`, or metrics token `10` times in a minute gets `429 Too Many Requests` with `Retry-After` for `300` seconds, even with the right token, on `/api`, `/brokers/*`, `/agent`, and `/-/metrics`. A correct token clears the count. Tune it with `DASHBOARD_AUTH_MAX_FAILURES` (`0` turns it off) and `DASHBOARD_AUTH_LOCKOUT_SECONDS`. Memory stays bounded at 10000 tracked addresses.
- **Helm chart** (`deploy/helm/bunqueue-dashboard`, published to `oci://ghcr.io/egeominotti/charts/bunqueue-dashboard`): runs the Docker image under the Kubernetes `restricted` Pod Security profile (non-root, every capability dropped, read-only root filesystem, `RuntimeDefault` seccomp) with liveness and readiness probes, rolling updates without downtime, optional Ingress, HorizontalPodAutoscaler, PodDisruptionBudget, metrics Secret and Prometheus Operator `ServiceMonitor`, plus a `helm test` hook. A JSON schema rejects invalid broker ids, URLs, tokens and ports at install time. CI lints the chart, renders every feature combination and validates the manifests against the Kubernetes schemas.
- **Docker image:** `/-/healthz` and `/-/readyz` probes (the image `HEALTHCHECK` uses them), `PORT` to listen above 1023 as a non-root user, `DASHBOARD_BROKERS` and restricted connections as above, and Caddy's Prometheus metrics at `/-/metrics` behind `DASHBOARD_METRICS_TOKEN`.

### Changed

- **Audit client address:** with `TRUST_PROXY=1` the audit log and the lockout now use the last `X-Forwarded-For` entry, the one the trusted proxy appended. Earlier entries come from the client and could be forged to dodge the lockout or fake the audit trail.
- **Docker image:** the Caddy binary no longer carries the `cap_net_bind_service` file capability, so the image starts in containers that drop every capability. Root keeps binding `:80` with Docker's default capabilities; a non-root user sets `PORT` above 1023.

## [1.3.0] - 2026-12-06

### Added

- **Read-only viewer mode:** start the dashboard with `DASHBOARD_READ_ONLY=1` and the server answers every state-changing `/api/*` and `/agent/*` request with `403 { ok: false, readOnly: true }` before it reaches Bunqueue or the control agent. Reads keep working. The value is strict (`1`/`true`/`yes`/`on` or `0`/`false`/`no`/`off`); anything else stops startup so a typo cannot leave a viewer deployment writable. The Docker image applies the same rule on its `/api/*` proxy.
- **Read-only in the browser:** a Read-only banner and topbar chip explain the mode on every page, and state-changing buttons refuse up front with a notice instead of opening a confirmation the server would reject. The browser learns the mode from the page the server sends, or from the first `403 { readOnly: true }` (kept per server, so switching fleet profiles does not inherit it). A refused change shows a calm "Read-only mode" notice instead of an error toast.
- **Audit log (`/audit`):** every change made through the dashboard server is recorded with time, a readable action (`Pause queue`, `Cancel job`, `Update server configuration`), target, result (`OK`, `FAILED`, `BLOCKED`), HTTP status, duration, and client address. Filter by result or text and export CSV with ISO-8601 UTC timestamps. The newest `1000` entries stay in memory (`DASHBOARD_AUDIT_CAPACITY`, `10` to `100000`); `DASHBOARD_AUDIT_LOG` also appends every entry as JSON Lines to a `0600` file. Request bodies, query strings, and tokens are never stored. New agent endpoint `GET /audit`, guarded like `GET /control/config`.
- **Docker audit:** the `/api/*` proxy logs each non-read request as one JSON line on stdout with `Authorization` and `Cookie` redacted.
- **Local or UTC timestamps:** Settings › Appearance › Time zone switches every timestamp (tables, Job Inspector, process logs) between the browser's zone and UTC, and the status bar names the active clock.

### Changed

- **Security headers:** the all-in-one server now sends a document `Content-Security-Policy` with `script-src 'self'` plus SHA-256 hashes of the exact inline scripts in the shipped `index.html` (an injected inline script cannot run), adds `form-action 'self'`, `Permissions-Policy` (camera, microphone, geolocation, payment, and USB off), and `Cross-Origin-Opener-Policy: same-origin`. The Docker image sends the same headers except the script hashes.
- With `TRUST_PROXY=1`, the first `X-Forwarded-For` hop is the audited client address.

## [1.2.4] - 2026-12-05

### Fixed

- **Release artifact lookup race:** `ci-gate.yml` now takes the CI run id from the passed `Stability gate` check itself instead of querying for a fully successful CI run. The gate can pass while the rest of its CI run is still finishing, so the old query could come back empty and the release then looked for `dist-<sha>` in its own run ("Artifact not found"). If the run id still cannot be resolved, the gate now fails with a clear message instead of handing the release an empty id.

## [1.2.3] - 2026-12-05

### Added

- **Dark theme** next to Cyber and Light: calm graphite surfaces, periwinkle and sky accents, and softer status colors. Pick it from the new sidebar Cyber / Dark / Light switcher (accessible name "Theme switcher"), Settings, the topbar chip (now cycles through the three themes), or `Cmd+K` / `Ctrl+K` (**Theme: Dark**). Saved preferences migrate automatically: the previous `dark` value meant the cyber look and stays on Cyber.

### Changed

- **Larger, fluid type scale:** the root font size moves from `clamp(12.5px, 12px + 0.16vw, 14px)` to `clamp(14px, 13.25px + 0.18vw, 16px)` (about 10 to 13 percent larger on laptop widths), and every fixed `text-[9px]`/`text-[10px]`/`text-[11px]` utility is now `rem`-based so the whole hierarchy scales together.
- **Readable UI font:** prose, labels, and navigation use Inter; tables, inputs, code, JSON, logs, and the terminal chrome (quick-view keybar, status footer, brand) keep JetBrains Mono so ids and numbers stay aligned.
- **Calmer layout:** the main scroll area reserves a stable scrollbar gutter (no sideways shift between pages), headings use balanced wrapping and paragraphs avoid orphaned words.
- **Compact ids:** the Jobs table shows UUIDv7 job ids as `01a2…fbffa9` like the rest of the dashboard; human-chosen custom ids are never abbreviated, only truncated with the full value on hover.

### Fixed

- Light theme cyan, success, and warning are slightly darker so they clear WCAG AA on the gray secondary surface too; a palette test now guards every theme's contrast.
- Queues and Jobs tables fit common laptop widths at the larger type size without horizontal scrolling.

## [1.2.2] - 2026-12-05

### Changed

- **Release reuses CI validation:** on pushes to `main`, `release.yml` now waits for the commit's CI Stability gate through `ci-gate.yml` and publishes the `dist/` and native binaries that CI run already tested, instead of running the full quality, browser, and five-platform native matrix a second time. Version tags and manual runs still validate inside the release workflow. `ci-gate.yml` exposes the CI run id as `artifacts_run_id`.
- **CI concurrency:** pull request runs still cancel superseded ones, but every `main` commit gets its own concurrency group, so Docker, Pages, and Release never wait on a cancelled or collapsed gate.
- **Native artifact retention:** tested executables are kept for 3 days so a queued or re-run release can still reuse them.

### Fixed

- **Flaky browser E2E start (`EADDRINUSE`):** fixed E2E ports (`49380-49384`, MinIO `49390`, docs `49556`) sat inside the OS ephemeral range, so a client socket opened while seeding could take the dashboard port first. They now use `29380-29384`, `29390`, and `29556`.

## [1.2.1] - 2026-12-05

### Fixed

- **Managed server first start:** the control agent now creates the SQLite data path's parent folder before spawning Bunqueue, so a fresh install with the default `./data/bunq.db` no longer crashes with `unable to open database file`.
- **Job Inspector stuck on "Loading job…":** a remount that keeps refs (React StrictMode, Activity) aborted the in-flight lookup but kept its route key, so deep links never refetched. The route key now resets on unmount.
- **Indistinguishable job IDs:** Bunqueue IDs are UUIDv7, so the first 8 characters only encode the creation time. Overview Recent Activity, Workers current job, and DLQ Control now show `formatShortId` (`01a2…fbffa9`) with the full ID on hover and copy.
- **Form control widths:** `Input` and `Select` no longer force `w-full` when the caller sets a width, fixing the full-width Job Inspector lookup selector and the collapsed log message field.
- **Overview queue ranking:** queues with in-flight work rank ahead of idle ones, and the header shows `busiest 6 of N` with a **View all N** link when queues are hidden.
- **Failure Diagnostics:** group titles keep the original error casing instead of uppercasing the message.
- **Table layout:** Jobs, Workers, and DLQ Control tables fit common laptop widths without horizontal scrolling or mid-word wraps in names and dates.
- **Cron Manager:** the Cron/Every toggle sits above the schedule field instead of floating beside its hint.
- **Paper-trading example:** `examples/trading-system.ts` accepts any healthy Bunqueue version instead of a pinned one.

### Changed

- **Unreachable server guidance:** error panels caused by gateway or network failures explain that Bunqueue is not reachable and link to **Control › Server**.
- **Readable job logs:** structured `{ timestamp, level, message }` entries render as time, colored level, and message.
- **Queue Detail:** removed the always-on amber Obliterate warning; the explanation stays on the disabled button.

## [1.2.0] - 2026-12-05

### Added

- **Cyber TUI dashboard redesign (`[cyber]` dark and `[light]` paper themes):** rebuilt the shell, typography, and operational views around a high-contrast monospace terminal aesthetic (`JetBrains Mono Variable`, sharp frame corners, braille stipple tracks) with a horizontal `1`-`8` quick-view `CyberKeybar`, bottom `StatusFooter`, `j`/`k`/`Enter`/`d` list navigation (`useCyberListNav`), `DotMatrixSparkline` 70x11 spectrum visualizer, borderless `SegmentedBar` load/heap gauges, `CyberTelemetryDeck` 3-column cockpit, `OverviewQueueTable`, and compact 1-line summary strips on Queues and Fleet.
- **Kubernetes Active-Active HA and PostgreSQL cluster discovery (`/fleet` and Overview):** added `PostgresClusterStatus` and `ReadinessResponse` draining contracts, clickable `CLUSTER online/total` header badge on Overview, automatic peer discovery from `GET /dashboard` (`bunqueue_brokers`) even behind a single Kubernetes Service VIP without control agents, `FleetClusterPanel` with deduplicated aggregate fleet telemetry and `DIRECT`/`PEER` broker table, and fleet-wide `Compact all (GC)` (`POST /gc`).
- **Kubernetes HA Ops Toolkit, KEDA autoscaling, and PG pool calculator (`/monitoring`):** added a dedicated **Kubernetes HA & KEDA** tab in `MonitoringSetup` with an interactive PostgreSQL 17-19 connection budget calculator (`replicas * (poolSize + 1)` plus workflow pools) and downloadable/copyable YAML manifests for Active-Active `Deployment` (`DATA_PATH=""`, `/healthz`/`/live`/`/ready` probes, `terminationGracePeriodSeconds: 45`), Prometheus Operator `ServiceMonitor`, and KEDA `ScaledObject`.
- **Workflow Engine v2 and PostgreSQL workflow backend:** added full support for the `cancelled` terminal execution state, Schema v2 execution/step metadata (`idempotencyKey`, `deadlineAt`, `needsRollback`, `waitEvent`, `sleepWakeAt`, `wakeAt`), guarded live cancellation (`POST /workflows/:id/cancel` with reason and compensation toggle), start options (`idempotencyKey`, `executionId`, `timeoutMs`), `GET /workflows/runtime/health`, and zero-DDL read-only + runtime PostgreSQL workflow support (`BUNQUEUE_WORKFLOW_POSTGRES_URL` and `BUNQUEUE_WORKFLOW_POSTGRES_NAMESPACE`).
- **Bunqueue 2.9.26 operator parity across Diagnostics, Server Control, MCP, Webhooks, and Failure Diagnostics:**
  - Surface amber `Draining` state on `GET /ready` HTTP 503 (`draining: true`), elapsed `storage.since` degradation timestamp, and copyable `bunqueue doctor --deep --json` and `bunqueue top --nodes` commands in Diagnostics.
  - Add Bunqueue 2.9.26 PostgreSQL tuning, proxy, and workflow env presets plus a Kubernetes static `BUNQUEUE_BROKER_ID` warning in `EnvVarsEditor`.
  - Support `BUNQUEUE_MCP_WORKFLOW_POSTGRES_URL` and `BUNQUEUE_MCP_WORKFLOW_POSTGRES_NAMESPACE` (with SQLite mutual-exclusivity warning) in MCP Server setup.
  - Document Webhook SSRF guardrails (private/reserved IP blocking, DNS delivery validation, disabled 3xx redirects) in `WebhookForm`.
  - Upgrade Failure Diagnostics (`failureGroups.ts` / `FailureDiagnostics.tsx`) with automatic secret redaction (Bearer tokens, JWTs, API keys, URL credentials), timestamp/IP/ID/hex normalization (preserving numeric HTTP error codes), percentage `share`, `firstObservedAt`, `primaryReason`, and `attemptPattern`.

### Changed

- **Pinned Bunqueue runtime to `2.9.26`:** updated `package.json`, `bun.lock`, PostgreSQL fleet validation (`schema 22` and Cyber TUI queue state selectors), demo fixtures (including simulated 3-pod Active-Active PostgreSQL HA cluster), and test contracts to validate against Bunqueue 2.9.26.
- **WCAG 2.2 AA accessibility compliance:** enforced explicit `>= 24px` CSS pixel target sizes across Sidebar navigation, CyberKeybar, telemetry links, StatusFooter, and Copy buttons, plus verified light-mode contrast across all updated components.
- **CI/CD pipeline & README refresh:** added a fast `preflight` skip gate and removed unused Bun dependency installation from the privileged `release` job in `release.yml`, added `~/.bun-npm` and Playwright browser `restore-keys` caching across `validation.yml` and `resilience.yml`, eliminated redundant typechecks in `pages.yml` and `lighthouse.yml`, added step summaries across `ci.yml`, `release.yml`, `docker.yml`, and `pages.yml`, refreshed `docs/screenshots/overview.png` with the Cyber TUI layout, and rewrote `README.md` with a 10-second quick-install guide.

## [1.1.6] - 2026-12-02

### Fixed

- **Docker `:latest` and semver tags on GHCR:** `.github/workflows/docker.yml` now resolves stable versions from `package.json` on pushes to `main` and publishes `:latest`, `:<version>`, and `:<major>.<minor>` alongside `:edge` (fixing stale `:latest` images when `release.yml` tags with `GITHUB_TOKEN`), and no longer cancels in-flight pushes on `main` or `v*` tags.

### Improved

- **PR Docker container smoke test and CI speed:** `.github/workflows/docker.yml` now runs a real container smoke test on pull requests and pushes (`docker compose config --quiet`, `--read-only` static SPA, `--read-only -e BUNQUEUE_URL=...` runtime proxy, and fail-closed invalid URL check) before publishing; added `~/.bun/install/cache` caching across `validation.yml`, `pages.yml`, `release.yml`, `lighthouse.yml`, and `resilience.yml`; added explicit timeouts and `set -euo pipefail` guards in `ci.yml`, `ci-gate.yml`, and `resilience.yml`.

## [1.1.5] - 2026-12-02

### Improved

- **Strict `--host` validation and port self-collision avoidance:** `scripts/serveCli.ts` now validates `--host` (rejecting whitespace, schemes, paths, or embedded `host:port` with exit code `2`), and interactive startup avoids assigning the local control agent onto the same port selected for `--port` when `--agent-port` is unset.
- **Installer and container hardening parity:** `install.ps1` now enforces `https://` for custom release base URLs (matching `install.sh`) and tolerates query/fragment tails on `releases/latest` redirects; both container Caddyfiles now set `persist_config off` alongside `admin off` and `auto_https off`.
- **Docs home page install tabs:** updated `docs/index.md` ("Four ways to run it") to lead with the verified one-line native installer (`install.sh` / `install.ps1`) and runtime Docker `BUNQUEUE_URL` / Compose commands.

## [1.1.4] - 2026-12-02

### Added

- **Verified one-line native installers (`install.sh` and `install.ps1`):** added POSIX shell (macOS/Linux `arm64`/`x64`, including Apple Silicon Rosetta detection) and Windows PowerShell installers published at the GitHub Pages root (`/install.sh`, `/install.ps1`) with rate-limit-free release tag resolution, mandatory `SHA256SUMS` verification, atomic binary replacement, `--version` pinning, `--dir`, and `--uninstall`.
- **Full standalone CLI ergonomics (`scripts/serveCli.ts`, `scripts/serveRuntime.ts`):** added strict CLI flags (`-p/--port`, `--host`, `-u/--url`, `--agent-port`, `--base-path`, `--attach`, `-o/--open`, `-v/--version`, `-h/--help`), clean exit-code-2 validation errors, `LOG_FORMAT=json` support across `agent/logger.ts`, interactive loopback port fallback when default ports are occupied (computing `allowedOrigins` strictly from the bound port), readable TTY startup banner with non-blocking `/health` reachability probe, and friendly `EADDRINUSE` diagnostics.
- **Turnkey Docker runtime `/api` proxy and Compose stack (`docker/Caddyfile.proxy`, `docker/entrypoint.sh`, `docker-compose.yml`):** enabled `-e BUNQUEUE_URL=http(s)://host[:port]` at container runtime with strict input validation, zero runtime disk writes (`read_only: true` compatible, `admin off`, `auto_https off`), SSE flushing (`flush_interval -1`), upstream `Host` forwarding, cookie stripping, build-time `caddy validate`, and a root `docker-compose.yml` wiring `ghcr.io/egeominotti/bunqueue:latest` and `ghcr.io/egeominotti/bunqueue-dashboard:latest` on loopback host ports.

### Changed

- **Relaxed end-user Bun runtime floor (`>= 1.4.0`):** separated CI/dev/Docker exact pinning (`.bun-version` checked by `scripts/check-bun-version.ts`) from end-user runtime compatibility (`assertSupportedBunVersion` across `scripts/serve.ts`, `scripts/dev.ts`, `agent/index.ts`, and `engines.bun: ">=1.4.0"`) so `bunx bunqueue-dashboard` works on newer Bun releases without crashing.
- **Updated installation documentation:** refreshed `README.md`, `docs/quickstart.md`, and `docs/deploy/*` with the one-line native installer, CLI flags, runtime Docker `BUNQUEUE_URL` proxy, and `docker-compose.yml`.

## [1.1.3] - 2026-12-02

### Added

- **AI agent repository harness:** added canonical `AGENTS.md`, scoped subdirectory guides (`src/AGENTS.md`, `agent/AGENTS.md`, `docs/AGENTS.md`), `.github/copilot-instructions.md`, `.graphifyignore`, and mechanical guardrail checker `scripts/check-harness.ts` (`bun run harness` and fast inner loop `bun run agent:check`) wired into `quality:static`.
- **Hover and focus route prefetching:** added shared lazy loader registry `src/lib/routePrefetch.ts` wired into `App.tsx` and `Sidebar.tsx` to warm route chunks before click (deduplicated and skipped under `saveData` or `2g` connections).
- **Redesigned documentation theme and components:** added custom VitePress obsidian/snow design tokens matching the dashboard, `CopyCommand.vue` (one-click terminal copy), `DocCards.vue` navigation grids, dark-themed Mermaid styling, and accessible `<details>` FAQ accordions.

### Changed

- **Complete README and docs rewrite:** rewrote `README.md` and all 44 documentation pages under `docs/` from scratch with concise human-written English, minimal copy-paste examples, and evergreen copy without hardcoded product or runtime patch versions. Updated UI descriptions across `src/` to be version-agnostic as well.
- **Faster initial load and smaller bundle (`121.7 KB` to `118.6 KB` gzip):** switched `ConnectionBadge` from legacy `api.health()` to `serverInfoApi.health()` (evicting legacy `src/lib/api.ts` from the initial entry chunk), split `useAlertRuntimeStore` out of `useAlertEngine.ts`, and lazily mounted `AlertEngineRunner` only when at least one alert rule is enabled.
- **Dependency cleanup and updates:** migrated directly from `react-router-dom` to `react-router` (`8.5.3`) and refreshed transitive dependencies (`bun update`), reaching 0 vulnerabilities across all audited packages.

### Removed

- **Disabled Copilot stack and redundant dependencies:** removed the disabled-by-default Copilot UI, store, runtime, and tests along with `ai`, `@ai-sdk/anthropic`, `@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/openai-compatible`, `zod`, `@types/node`, `react-router-dom`, and all 12 obsolete `package.json` overrides.

## [1.1.2] - 2026-12-02

### Added

- **Full Bunqueue 2.9.23 operational parity:**
  - Support full `RepeatOptions` (`repeat.pattern` cron schedules alongside `repeat.every`, plus `limit`, `tz`, `startDate`, `endDate`, `immediately`, `offset`, `jobId` with ISO-to-epoch-ms normalization and cross-field safety validation) and `backoff.maxDelay` across Add Job, Bulk Add, Clone Job, and Cron (structured `{ type, delay, maxDelay? }` backoff).
  - Expose `stallTimeout`, `stackTraceLimit`, and `dedup` (`ttl`, `extend`, `replace`) directly in Add Job (automatically routing through bulk enqueue to prevent single-route option drops).
  - Add zero-downtime TLS certificate reload (`SIGHUP` via `POST /control/reload-tls` and a **Reload TLS** button in Server Control when running with `TLS_CERT_FILE` + `TLS_KEY_FILE`), Flow `getDependencies` cursor/count pagination, per-queue active workers and priority bucket breakdown in Queue Detail (`GET /queues/:q/workers`, `GET /queues/:q/priority-counts`), optional `progressMessage` + bounded **Wait for completion** (`POST /jobs/:id/wait`) in Job Inspector, TCP client count and CLI diagnostic tips in Diagnostics, full 2.9.23 worker telemetry (`concurrencySlots`, `hostname`, `pid`, `concurrency`, `currentJob`, `uptime`) in Workers, full job metadata in Job Inspector, and `timezone`/`priority`/`maxLimit` in Cron.
  - Upgrade MCP Server setup to full Bunqueue 2.9.23 parity: add **Streamable HTTP** transport (`BUNQUEUE_MCP_TRANSPORT=http`), document opt-in Workflow (`BUNQUEUE_MCP_WORKFLOW_DB`) and Dynamic Toolset/Agent Profile (`BUNQUEUE_MCP_PROFILE=agent`) tools, `BUNQUEUE_MCP_CONFIRM=destructive`, and `bunqueue-mcp --doctor --json`, and add Prometheus alert templates for `bunqueue_backup_consecutive_failures`, `bunqueue_backup_failures_total`, and `bunqueue_queue_metrics_omitted`.
- **Dashboard UI/UX & operator ergonomics:**
  - Supercharge `CommandPalette` (`⌘K` / `Ctrl+K`) with multi-token + keyword synonym search, direct smart jumps (`Inspect job`, `Inspect custom ID`, `Open queue`, `Global search`), quick node/profile switching, and opt-in Copilot launch without pulling `copilotStore` into default bundles.
  - Add interactive pointer hover crosshairs and tabular value readouts to `AreaChart`, clickable parent breadcrumbs and mobile active-node indicator in `Topbar`, live breaching-alerts badge in `Sidebar`, route skeleton fallback in `AppLayout`, page keyboard shortcuts (`/` to search, `r` to refresh), clearable filter inputs, cron preset chips + queue datalists, `?queue=` deep-link pre-fill on Add Job & Metric History, actionable `StatCard` links on Overview, and cross-page deep-links & copy buttons across Jobs, Job Inspector, Queue Detail, DLQ, Logs, Metrics, Flows, Webhooks, Workers, Fleet, and Discovery.

### Changed

- **Zero Oxlint / React Compiler warnings (118 → 0 across 747 files):** replaced cascading `useEffect` state resets and render-time ref mutations across core hooks (`usePolledData`, `useActivityStream`, `useThroughputSeries`, `useServerActionGuard`, `useControlActionGuard`) and 30+ pages/forms with synchronous render-time scoped state (`useScopedState`) and monotonic session versions.
- **Performance & bundle efficiency:** dropped the monolithic `bq` barrel and full `package.json` metadata from the initial entry chunk (keeping the default initial bundle at ~121.7 KB across 4 chunks with 108 KB headroom); eliminated idle polling timers while hidden and paused automatic polling on HTTP 401; replaced unbounded SSE timestamp arrays with an O(1) circular-bucket `RollingRateCounter` and demand-driven batch flushes; parallelized Queue Detail fetches, added `PRAGMA busy_timeout = 2000` and single-execution `statement.declaredTypes` in the SQLite inspector, added bounded concurrency and 64 KiB slab CSV streaming in the control agent, and memoized heavy shell/table/chart/workflow/log subtrees.
- Standardize WCAG AA light-theme contrast (`light:text-*-700` / `text-warning`) and `focus-visible` outlines across control pages and features, replace the non-existent `METRICS_ENABLED` preset in Server Control with accurate Bunqueue 2.9.23 environment presets, and remove the stale 2.9.4 MCP `register_worker` workaround notice.

### Fixed

- **Core hooks, SSE, transport, exports & demo parity:** prevent `A → B → A` state/session resurrection and permanent `loading`/`busy` lockouts across `useScopedState`, `useActivityStream`, `useThroughputSeries`, `QueryRunner`, `DiscoveryFilters`, `LogsPro`, `useDatabaseController`, `WaitForJobAction`, `useFlowExplorer`, and `JobLogs`; fix `sse.ts` `pendingCr` handling across empty chunks and mixed `\r\n`/`\r\r` boundaries; harden CSV formula-injection neutralization (including leading whitespace and LF) across both client exports and the agent SQLite CSV exporter; enforce single-pass captured-JSON validation on `encodedBulkJobRequest` against nested `toJSON`/getter traps; fix `AuthGate` concurrent 401 queueing, `CommandPalette`/`Copilot` focus traps and IME handling, and `formatBytes`/`formatMs`/`jobDuration` edge cases.
- **Agent, standalone proxy & security:** wire shared `shutdownSignal` for remote flow waits; configure `idleTimeout: 130` and disable idle timeouts on proxied SSE streams; harden `Host` header parsing, `:443`/`:80` reverse-proxy Origin matching, RFC 9110 hop-by-hop header stripping, and `StatusConsole` external URL scheme validation; guard `ProcessManager.reloadTls()` against Windows, exited children, `ESRCH`, and `process.env` precedence; guard `QueueWorkersCard`, `JobInspector`, `Discovery`, `DlqPro`, `Diagnostics`, `Benchmark`, `ServerControl`, and `Database` against malformed payloads, stale selections, and race conditions.

## [1.1.1] - 2026-12-01

### Changed

- Pin Bun `1.4.5` across runtime, CI, Docker, types, and packaging (previously `1.4.4`).
- Update `bunqueue` to `2.9.23` and refresh application and development dependencies (Playwright `1.65.2`, Vite `8.4.0`, Oxlint `1.96.0`, AI SDK `7.0.187` and providers, React Router `7.18.7`, Zustand `5.1.0`, Mermaid `12.4.1`, Tailwind CSS `4.3.5`, msgpackr `2.1.4`), plus transitive overrides for `cross-spawn` and `ws` so `bun audit --audit-level=high` reports zero vulnerabilities.

### Fixed

- **Agent & standalone proxy security and reliability:** isolate leading-dash backup restore keys behind `--`; prevent `handle.shutdown()` deadlocks when a backup is active; harden `hostnameOf()`, `isLoopbackHost()`, and `resolveAllowedHosts()` against crafted authorities and wildcard `0.0.0.0`; compare agent tokens in constant time (`timingSafeEqual`); gate `/backup/*` routes under external mode (`BUNQUEUE_MANAGED=0`); fix UTF-8 byte-length truncation and dynamic buffer growth in CSV export; break the `agent/workflow/runtime.ts <-> runtimeConfig.ts` circular import; handle worker `close`/`messageerror` and clean CORS/CSS caching in `serveHandler`.
- **Core clients, hooks & shell:** guard cron expression parsing against prototype lookups; avoid unnecessary queue/DLQ fetches in `useAlertEngine`; dispatch `auth:required` on HTTP 401 in `api.ts` and `sse.ts` and propagate `AbortSignal` across read endpoints; pin credentials and stop infinite retries on 401/invalid queues in `useActivityStream`; preserve polled data across `refreshMs` updates in `usePolledData`; fix `AuthGate` focus trapping, `CommandPalette` state resets, and `StatusBadge`/`toCsv`/`format`/`flowLayout` edge cases.
- **Feature modules & control pages:** fix healthy `/workflows` overview rendering and deduplication; optimize `FlowCanvas`, `flowTraversal`, and `FlowTreeReader`, and preserve commas in `FlowParentResults`; fix `Fleet` abort propagation and concurrency bounds; stop over-paginating single-queue discovery scans and keep browser history working when loading saved views; preserve `QueueOperations` limits on refresh errors and format `-2`/`-1` TTLs; race `backupRunnerCoordinator` waiters against `AbortSignal`; use iterative DFS in `bulkDependencyError`; pin targets in `loadAllQueuePages`; reset stale queue/table state across connection switches in `QueueControl`, `DlqPro`, `DlqControl`, `Database`, `Dlq`, `Jobs`, `Logs`, and `LogsPro`; preserve duplicate SQL column names on JSON export; keep failed jobs selected during bulk promote.
- **Benchmark, Server Control, Diagnostics, Settings, Copilot & Demo mode:** preserve `ownJobIds` on transient mid-run heartbeat failures, add an RFC 4122 UUID v4 fallback for plain-HTTP origins, and surface a `preflight` phase; keep `EnvVarsEditor` mounted across identical 3 s config polls and make `UptimeTicker` hidden-tab-aware; guard degraded `/ready` payloads missing `storage`; handle non-JSON HTTP error bodies in Settings health checks; avoid marking executed Copilot mutations as declined on late turn aborts, trim model IDs, and exclude error bubbles from chat history; bring Demo mode routes (`/agent` prefix, SSE queue filter & cancel, `/workflows/runtime/initialize`, `/jobs/:id/children`, `getParentResult`, pagination, read-only `queueOperations`, `storageMode`, and `/dashboard` workers) in line with production contracts.

## [1.1.0] - 2026-10-27

### Added

- Discover jobs across configured Bunqueue profiles with metadata/correlation-ID
  search, browser-local saved views, URL filters and explicit scan coverage.
- Group observed failures and DLQ entries by error signature, with original-job
  inspection that validates the source connection before switching profiles.
- Read native completed and terminal-failed queue history for 1 hour, 24 hours
  or 7 days, showing retained coverage, unknown gaps and window totals separately
  from lifetime counters.
- Export native Prometheus scrape configuration and example alert rules, with
  clear links to server Webhooks and browser-local Alerts.

### Changed

- Extend only the metric bridge's bounded pagination to support 7-day history;
  preserve group pagination and existing operation safety gates.
- Document native operation limits, retention, agent requirements and external
  monitoring setup. Keep implementation plans out of the published docs.

### Fixed

- Constrain file downloads to inert MIME types, preventing supplied Blob metadata
  from overriding the requested JSON, CSV or YAML format while preserving bytes.

## [1.0.5] - 2026-10-26

### Changed

- Rewrite the README around first-run setup, operational capabilities, deployment
  choices and the current configuration, with direct links to the full guides.
- Use the original Bunqueue logo in the README, documentation and application
  favicons, replacing the separate dashboard illustrations.

## [1.0.4] - 2026-10-26

### Changed

- Update the application and development dependency tree to current releases:
  AI SDK 7.0.154 and its providers, msgpackr 2.1.2, MCP SDK 1.32.2,
  Playwright 1.64.1, Vite 8.3.5, VitePress 2.0.0-alpha.21, Tailwind 4.3.3,
  Oxlint 1.89, fonts, Zustand and their compatible transitive dependencies.
- Keep the Playwright container aligned with the test runner and update the
  security overrides within the major versions required by their consumers.
- Enable Copilot in the managed CI fixture so provider transport, tool
  continuation and cancellation checks execute on every validation run.
- Update all outdated GitHub Actions, paired artifact/Pages producers and
  consumers, and the isolated npm publisher to npm 12.2.1 on Node 24.
- Preserve the implicit-`any` declaration policy through a local Oxlint plugin
  running on Bun. Native `bun check` continues to check all four projects.
- Report new React Compiler adoption diagnostics as warnings while keeping hook,
  global-mutation and immutability errors blocking, with narrow documented
  exceptions for test probes and mutable refs in event handlers.
- Add frozen MessagePack 1.12.1 fixtures to verify that the new decoder retains
  persisted workflow values, large integers, shared identities and cycle safety.

### Fixed

- Match the header search/settings accessible names to their visible labels,
  retaining the complete WCAG A/AA browser checks with the newer axe-core.
- Let the documentation frontmatter parser use its supported safe YAML major,
  removing the obsolete global v3 override and rejecting executable YAML tags.
- Preserve a manual queue/status choice when initial queue discovery finishes,
  preventing stale default navigation from exporting another queue's jobs.

### Removed

- Remove the unused VitePress Twoslash integration and its dependency tree.
  Normal syntax highlighting and Mermaid diagrams remain available.
- Remove the standalone TypeScript compiler and its former lint-scanner script.
- Remove the AI SDK patch, now included upstream, and the obsolete Docker copy.

## [1.0.3] - 2026-10-26

### Added

- Worker inventory search covers names, IDs, queues, hosts and status across the
  complete registry, with pagination instead of truncating after 100 workers.
- Jobs can export all matching records across pages, with a 10,000-job scan
  limit, cancellation when the target changes and explicit live-queue limits.
  Page exports remain available for Jobs and DLQ.

### Changed

- Project typechecks use Bun's native `bun check`, and formatting uses native
  `bun fmt` with the existing style and ignore policy. The redundant oxfmt
  dependency is removed; TypeScript remains for Twoslash and the lint guard API.
- The public Bunqueue client and default managed-server command now use
  Bunqueue 2.9.20. Setup instructions and demo data follow the same package pin;
  saved commands and explicit environment overrides retain precedence.
- MCP setup and discovery match all 79 tools in Bunqueue 2.9.20. PostgreSQL
  fleet and upgrade validation now assert schema 21.
- The mobile Jobs page offers a compact statistics summary with expandable
  detail and keeps row actions visible during horizontal scrolling.
- npm releases are published through npm trusted publishing (OIDC) with a
  signed provenance attestation, instead of a long-lived `NPM_TOKEN`. The
  package is packed with Bun in a job that holds no credential; a separate job
  only downloads that tarball and publishes it with the npm CLI.
- Dependency updates collected from the pending Dependabot pull requests:
  React and React DOM 19.3, Zod 4.6 and happy-dom 20.14 (the newest releases
  within the existing ranges, slightly newer than the ones the Dependabot pull
  requests proposed), VitePress 2.0.0-alpha.20 and
  `@shikijs/vitepress-twoslash` 4.4.3. The documentation's code tooltips pin
  `@shikijs/vitepress-twoslash` to exactly 4.4.3: 4.5 requires floating-vue
  5.4, whose menu component no longer has the popper that the plugin patches,
  so every documentation page logged "Failed to patch FloatingVue". The Docker
  image now serves the dashboard from Caddy 2.10 (previously 2.8).
- The workflows use the Node 24 releases of their GitHub actions:
  `actions/checkout` v7, `actions/setup-node` v7 (the npm publishing job, still
  pinned by commit), `actions/attest-build-provenance` v4,
  `actions/configure-pages` v6 and `github/codeql-action` v4.
- The release workflow's two checkouts no longer persist the GitHub token in
  the repository's Git configuration, so dependency installation and packaging
  cannot reuse it; neither job runs an authenticated Git command (the release
  tag is created through the GitHub API).

### Fixed

- Jobs follow queue and state changes in browser history. Selection and page
  generations reset across queue, page and server changes, including a rapid
  switch back to the original server, and obsolete callbacks cannot revive them.
- DLQ CSV downloads contain the visible filtered rows in their displayed order
  and identify the exported page in the filename.
- Successful workflow reloads clear obsolete initialization errors.

### Security

- `bun audit --audit-level=high` passes again after advisories published since
  1.0.2: the `overrides` move DOMPurify (used by Mermaid) to 3.4.17, which
  fixes a critical `SAFE_FOR_TEMPLATES` bypass and a high-severity `IN_PLACE`
  issue, and ip-address to 10.7.4; Hono, used by the MCP SDK in development,
  moves to a patched release within its range. Mermaid 12.2 and its strict,
  browser-only documentation renderer resolve the remaining KaTeX advisory;
  happy-dom, body-parser and fast-uri also use patched versions. The full
  dependency audit reports no vulnerabilities.
- Workflow status GET requests no longer import modules or initialize workers.
  Initialization uses an idempotent POST protected by the agent's authentication
  policy. Configuration and status reads also require the configured agent
  token because their snapshots can include environment secrets.

## [1.0.2] - 2026-10-22

### Changed

- The dashboard now requires Bun 1.4.4 (previously 1.4.2). The npm package
  (`bunx bunqueue-dashboard`) refuses to start on any other Bun version; the
  standalone binaries and the Docker image bundle their own runtime and need no
  Bun at all. CI, the Docker build stage and `bun-types` use the same version.
- CI/CD runs much faster. The validation workflow now fans out into parallel jobs:
  the `quality` checks are split into static, unit and four runtime groups (the
  new `quality:*` scripts, which `bun run quality` chains locally), the browser
  E2E runs as six independent suites, and the native binaries start as soon as
  the bundle is built instead of after every quality check. Browser jobs cache
  Playwright browsers and skip the duplicate typecheck. Firefox and WebKit run
  inside the official Playwright image (no slow apt step), and
  `version:check` keeps its tag equal to `@playwright/test`.
- The multi-arch Docker image builds without QEMU emulation. The build stage
  produces static files, so it now runs once on the builder's native platform
  and both the amd64 and arm64 images only copy its output (the arm64 build
  used to emulate `bun install` and the Vite build).
- Docker and Pages no longer repeat the whole validation on a push to `main`:
  they wait for CI's `Stability gate` on the same commit (`ci-gate.yml`). Version
  tags and manual runs still validate in full.
- The README now opens with the narrated 4K video tour on YouTube (7:45, English
  with subtitles), recorded against a real bunqueue server under live traffic. It
  replaces the old animated GIF, which still showed the Copilot removed in 1.0.1.

### Fixed

- Dependabot can update dependencies again: it was configured for the `npm`
  ecosystem, which cannot update `bun.lock`, so every weekly run failed. It now
  uses the `bun` ecosystem with the same groups.
- The soak test's memory budget no longer fails at random on Linux. It measured
  memory without collecting garbage first, so the reading swung between 53 and
  153 MiB of growth for the same run; it now forces a full collection before
  each sample (12 to 26 MiB measured), so only retained memory counts.
- Restore confirmations no longer go stale because of SQLite's `-shm` file. That
  shared-memory index appears and disappears as connections open and close
  (the last one deletes it) without any write, so comparing it rejected valid
  restores, for example right after the server stopped. The check now compares
  path, existence, size, WAL size and modification time.
- Restoring an S3 backup no longer fails with "Database changed after restore
  confirmation" when the in-agent Workflow Engine still held the database open.
  The agent released that connection before checking the operator's
  confirmation, and SQLite's WAL checkpoint on close changed the files, so a
  valid confirmation was rejected. The confirmation is now verified first.
- A rejected restore now names every field that changed (for example
  `walSize 4152 → 0`), so the cause is visible instead of a generic message.

### Security

- `bun audit --audit-level=high` passes again; it was failing the CI quality
  gate on 10 high and critical advisories. The MCP SDK moves to 1.32.1 and Vite
  to 8.1.6, and patched transitive versions of Vue (3.5.44, for
  `@vue/server-renderer`), markdown-it, proxy-addr, source-map-js and tinypool
  are pinned through `overrides`.

## [1.0.1] - 2026-10-01

### Removed

- Switch the experimental in-app Copilot off in every official build (npm,
  standalone binaries, Docker image, live demo). There is no Copilot button and
  its ~45 KB (gzip) AI SDK chunk is no longer shipped. A custom build can opt
  back in with `VITE_ENABLE_COPILOT=1 bun run build`; the documentation says so.
- Drop the remaining "beta" labels from the Copilot button and the README.

## [1.0.0] - 2026-10-01

First stable release. The dashboard now follows Semantic Versioning: breaking
changes to configuration, routes or the agent API only ship in a new major
version. This release closes every defect found by a full audit of the agent,
the all-in-one server, the client libraries and every page.

### Changed

- Mark the dashboard stable: README and sidebar no longer show the beta label,
  and the security policy now supports the latest `1.x` release.
- `bun audit` runs without exceptions: React Router 7.18.4 fixes the previously
  ignored advisory, Mermaid moves to 11.17.2, and patched transitive versions of
  brace-expansion, js-yaml, DOMPurify, fast-uri, ip-address and markdown-it are
  pinned through `overrides`.
- The managed launch command (`BUNQUEUE_START_CMD` / Server ▸ command) accepts
  quoted paths with spaces, e.g. `"C:\Program Files\bun\bun.exe" run main.ts`.

### Fixed

- **Agent:** the managed status probe uses HTTPS (and the configured private CA)
  when server TLS is enabled, so a TLS server no longer stays "waiting for
  health" forever. Restoring a backup closes the Workflow Engine first, so it
  never keeps writing to the replaced SQLite file after a crash. The `[::1]`
  loopback target is accepted. Process-state conflicts return 409 and a child
  that survives SIGKILL returns 500 instead of 400.
- **All-in-one server:** the `/api` proxy no longer forwards the browser's
  `Host`, cookies or hop-by-hop headers (including those named in `Connection`)
  to `BUNQUEUE_URL`, so host-routed ingresses in front of Bunqueue work.
- **Docker image:** a missing `/assets/*` file is served with `no-store` instead
  of being cached as immutable for a year during rolling deploys.
- **`bun start`:** waits for the agent's full 30 s drain before force-killing it
  (no orphaned Bunqueue server) and exits non-zero when a service is killed by a
  signal.
- **Release workflow:** tags the validated commit instead of the current `main`
  head, publishes only from `main` or a version tag, and anchors artifact names
  on the exact tag so hyphenated pre-release tags upload cleanly.
- **App shell:** "Skip to content" focuses the page instead of reloading the app
  at the base URL (which dropped in-memory tokens). A failed page or Copilot
  chunk is fetched again after navigating away or closing the panel instead of
  requiring a full reload. Page titles resolve case-insensitively, the toast
  live region announces the first toast, and the clipboard fallback keeps focus.
- **Settings migration:** a legacy `/api` connection is migrated to the runtime
  mount path during real hydration, so sub-path deployments stop calling `/api`.
- **Jobs and queues:** classic Queue detail shows the job's real name and no
  longer crashes on object-valued `data.name`; classic Jobs search matches the
  displayed name; Jobs, DLQ and DLQ Control selectors recover when the selected
  queue or reason disappears; queue depth trends use the real sample period.
- **Mutations with blank inputs:** a cleared journal retention no longer trims
  the whole journal, a cleared Workflow minimum age no longer deletes every
  execution, a rate limit in "Expires after" mode requires its TTL, and Bulk
  Add rejects an invalid job `name` instead of routing jobs to `default`.
- **Clone and payloads:** cloning a flow child drops broker-owned flow metadata,
  and Add Job / Bulk Add reject those reserved keys in job data.
- **Benchmark:** count-mode runs with several workers no longer end with a false
  "could not be drained" error, and a genuinely lost job still ends the run.
- **Live activity and alerts:** progress events no longer inflate the Active
  counter, reconnect backoff resets after a healthy stream, and the "waiting
  jobs" alert includes prioritized jobs, matching Overview.
- **Other pages:** a webhook toggle interrupted by navigation no longer locks the
  row; Usage tolerates a malformed overview; backup operations follow an
  agent-only connection switch; the row drawer explains values unavailable
  without a rowid; the queue group console clears the previous group's readback
  and disables actions with invalid numbers; S3 retention shows its range error;
  the Flow DAG layering stays acyclic on corrupt data; Bulk Add reports
  whole-text JSON errors; cron previews are labelled as browser-local time.
- **Tests:** the managed S3 browser scenario uses the maintained `pgsty/minio`
  fork, since the upstream `minio/minio` images were withdrawn from Docker Hub
  and quay.io and the scenario could no longer start.

## [0.0.47] - 2026-09-08

### Fixed

- Preserve validated server settings across agent restarts using a private atomic
  configuration snapshot; failed writes leave the previous state intact.
- Run database browsing, custom SQL, CSV exports and Workflow storage reads in
  disposable processes, with real cancellation, bounded output and cleanup even
  after abrupt agent termination.
- Resolve embedded worker paths on Windows as well as macOS and Linux, including
  the percent-encoded virtual root emitted by Windows executables.
- Use a dedicated IPC channel for SQLite process requests and parent liveness,
  keeping supervision responsive while a database read is running.
- Preserve explicit query/export worker URL overrides inside the isolated process.
- Require the complete quality, Playwright and native-binary validation gate
  before publishing releases, npm packages, Docker images or GitHub Pages.
  Release artifacts are the exact executables tested on all five native platforms.
- Protect `main` with mandatory pull requests and an up-to-date Stability gate
  from GitHub Actions.

### Added

- Enforced 88% line / 89% function coverage floors for logic and individual
  minimums for critical lifecycle, authentication, persistence and SQLite modules.
- Short CI and extended scheduled resilience checks for large databases, process
  cleanup, memory growth, control responsiveness and real-browser reconnections.

## [0.0.46] - 2026-09-08

### Fixed

- Make managed browser navigation checks tolerate page-owned query parameters
  while checking the exact origin and route, and verify the selected Workflow
  execution explicitly to avoid a timing-dependent CI failure.

## [0.0.45] - 2026-09-08

### Added

- Add thirteen managed-server browser scenarios for Workflow signals, compensation
  and archives, Flow methods, job scheduling/logs, Queue SDK policy and telemetry,
  SQLite inspection/export, MCP and workers, settings/process controls, Copilot
  confirmation/cancellation and real local S3 backup/restore. Run them in Chromium CI.
- Add browser-fixture typechecking, a dedicated Bulk Add Jobs guide and browser
  regressions for every documentation URL on desktop/mobile plus search/history.

### Changed

- Pin Bun 1.4.2 across local tools, runtime, containers and CI.
- Put the published documentation prominently in the README and update the
  verification matrix, database timeout, webhook retries, S3 restart semantics,
  provider compatibility and MCP installation/worker-ID guidance.

### Fixed

- Preserve VitePress router options during view transitions so direct clean
  documentation URLs do not hydrate into a 404 page.
- Give the Copilot custom Base URL input an explicit accessible label.
- Apply a minimal, version-pinned AI SDK patch so cancelling a browser turn
  handles its telemetry completion rejection without an unhandled AbortError.
- Use a JSON import attribute in the Node-hosted Playwright operations fixture.
- Isolate Queue SDK and Settings connection fixtures so Linux test order cannot
  leave an invalid agent URL in unrelated save tests.

## [0.0.44] - 2026-09-05

### Added

- Add eight real-server browser scenarios for job submission and bulk import,
  persisted inspection, benchmark reconciliation, SQLite queries, webhook
  registry operations, live monitoring, alerts and DLQ triage. All 42 browser
  tests pass across Chromium, Firefox and WebKit.
- Document section-by-section verification, reproducible commands, external
  integration limits, and browser-local alert rules.

### Changed

- Clarify README setup and validation commands, distinguish the quality gate
  from browser tests, and update current S3 and Workflow documentation to Bunqueue 2.9.4.

### Fixed

- Compare Fleet browser connection results with the version verified on the
  running broker, removing the obsolete hard-coded Bunqueue 2.9.3 expectation.

## [0.0.43] - 2026-09-05

### Added

- Add modular paper-trading examples for flow ordering, risk rejection, transient
  retries, group limits, deduplication, DLQ and restart persistence. Examples now
  participate in the TypeScript gate and satisfy the source-size and lint rules.

### Changed

- Upgrade the bundled Bunqueue client and default managed server command to
  2.9.4. Existing 2.9.3 persistence schemas and public protocols are unchanged.
- Runtime validation now checks the installed dependency against the project
  pin and probes each running broker's version instead of printing a fixed label.

### Fixed

- Wait for PostgreSQL TCP readiness in fleet tests, rather than the temporary
  initialization socket, and retain legacy broker startup logs on failure.
- Apply the same Flow safety policy in the UI, browser transport, agent route
  and service: refuse payload replacement, retry, job removal and unprocessed
  child removal. Priority, delay and promotion follow the ordinary job state gates.
- Connect Queue, Flow and Workflow agent bridges to native TLS brokers with
  certificate verification and optional private CA trust. TLS settings invalidate
  persistent Workflow connections. Add an end-to-end TLS test for all bridges
  and rejection of an untrusted certificate.

## [0.0.42] - 2026-09-02

### Added

- Added Bunqueue 2.9.3 group controls across embedded, TCP and PostgreSQL
  deployments: atomic `group.maxSize`, the full grouped-priority range,
  pause/resume, bounded pending-job pages and per-priority counts are now
  operable from Add Job, Bulk import and Queue Control.
- Added completed-history environment presets for the separate hot
  `BUNQUEUE_MAX_COMPLETED_JOBS` cap and durable age-based
  `BUNQUEUE_COMPLETED_RETENTION_MS` policy.
- Added real runtime coverage for group admission and priority scheduling, plus
  a three-broker Dashboard scenario that creates, inspects, pauses and resumes
  groups through different PostgreSQL brokers.
- Added a real published-npm 2.9.2 schema-35 to 2.9.3 schema-37 SQLite migration gate that
  verifies durable completions survive both the upgrade and a constrained hot
  recovery cache.
- The three-broker PostgreSQL gate now creates schema 19 and a job with the
  published 2.9.2 package, upgrades to schema 20, and proves that 2.9.3 can read
  the pre-upgrade job before exercising the fleet.

### Changed

- Pinned the managed CLI, public client, demos, documentation and every runtime
  gate to Bunqueue 2.9.3 while retaining Bun 1.4.0 everywhere.
- Updated the migration contract to SQLite schema 37 and PostgreSQL schema 20,
  with coordinated namespace-upgrade and no-downgrade guidance.

### Fixed

- Prevented `groupMaxSize` from being silently lost by Bunqueue's single-job
  HTTP route: the Dashboard uses the bulk route for capped groups even when
  submitting one job.
- Invalidated Queue SDK snapshots and post-mutation refreshes when the active
  Fleet profile changes, preventing a response started on one broker from
  being displayed or continued against another.

## [0.0.41] - 2026-09-02

### Added

- Added named Bunqueue connection profiles with one paired control agent and
  isolated in-memory server/agent credentials per node, plus global switching
  from Settings and the sidebar without stale cross-target data.
- Added the Fleet operator page for concurrent node/API health, per-broker
  Start/Stop/Restart, safe PostgreSQL target/namespace grouping, and direct
  activation of any configured broker.
- Added a Docker-backed runtime gate that starts three authenticated Bunqueue
  2.9.2 brokers and three agents on PostgreSQL 18.6, then proves cross-broker
  jobs, leases, queue state, cron schedules, and rate limits.
- Added comprehensive API, demo, page, route, worker, mutation-safety, client,
  inventory, and browser-route tests so every application module has an
  explicit unit, runtime, or browser test strategy.

### Changed

- Made every server, agent, polling, SSE, Flow, Workflow, Queue, Database, S3,
  Benchmark, alert, and Copilot identity include the active connection profile
  and its paired agent target.
- The canonical real E2E gate now includes the three-broker PostgreSQL topology;
  documentation distinguishes PostgreSQL-wide queue state from node-local
  lifecycle, webhooks, process state, and Workflow Engine storage.

### Fixed

- Benchmark workers now request explicit owners and carry Bunqueue 2.9.2 lease
  tokens through heartbeat, acknowledgement, and pre-ACK compensation, making
  PostgreSQL claims safe across brokers.
- PostgreSQL status now exposes only a credential-free topology label, and
  connection schema-v4 migration strips legacy secrets and unsafe targets.
- Oxlint policy tests now execute Oxlint and its type-aware tsgolint backend
  through pinned Bun 1.4.0, without depending on a system Node executable.

## [0.0.40] - 2026-09-02

### Changed

- Pinned the local runtime, package metadata, Bun types, Docker build, every CI
  workflow, tests, and registry publishing to Bun 1.4.0; npm publication now
  runs through Bun instead of a separate Node/npm toolchain.
- The one-command development launcher now starts Vite explicitly through Bun,
  so it no longer depends on a `node` executable being present on the machine.
- Added the complete Bunqueue 2.9.2 group operations surface to Queue Control:
  group and aggregate counts, active count, rate-limit read/set/remove/TTL, and
  concurrency read/set/remove, with target pinning and live E2E coverage.
- Pinned the managed server, installable client, demo, package validators, and
  E2E contract to Bunqueue 2.9.2, including the PostgreSQL schema-19 upgrade
  boundary for multi-broker deployments.

### Fixed

- PostgreSQL mode now fails before spawning without a connection URL and reports
  its effective storage backend and namespace in Server Control while keeping
  SQLite-only database and backup operations unavailable.
- The packed-package runtime smoke now uses Bun's native pack and install commands,
  so the Bun-only quality gate no longer fails on machines without Node/npm.
- Compatibility documentation now states the exact operator-safe Bunqueue 2.9.2
  bulk enqueue surface instead of implying support for unsafe Flow topology or
  inert persistence-only fields.

## [0.0.39] - 2026-08-31

### Added

- Added managed PostgreSQL storage detection. The control agent now removes
  conflicting SQLite path aliases before launch and returns explicit SQLite-only
  errors for Database inspection and S3 backup routes.

### Changed

- Pinned the installable Bunqueue client and managed server command to 2.9.0,
  retained compatibility with the 2.9.2 server release, and raised the runtime,
  CI, Docker, and type baseline to Bun 1.4.0.
- Aligned Cron Manager with Bunqueue 2.9's Bun-native grammar: standard five-field
  schedules and leading-seconds six-field schedules are previewed and accepted,
  official `@hourly`/`@daily`-style shortcuts are expanded, and Croner-only
  extensions fail before submission.
- Validated Bunqueue 2.9's `Queue.removeDlqJob()` contract end to end, while
  keeping it unavailable as an operator action because queue + job ID is not
  an atomic generation precondition when custom IDs can be reused.
- Updated operator copy, demo fixtures, API mapping, guides, and safety notes for
  the Bunqueue 2.9 contract and its PostgreSQL/SQLite boundaries.

### Fixed

- Prevented a PostgreSQL-managed broker from receiving an injected
  `BUNQUEUE_DATA_PATH`, which Bunqueue 2.9 correctly rejects as ambiguous storage.

## [0.0.38] - 2026-08-15

### Changed

- Replaced Biome with the latest Oxlint, Oxfmt, and type-aware tsgolint releases
  for linting, safe fixes, import ordering, formatting, editor configuration,
  and the canonical CI quality gate without weakening the former error policy.

### Fixed

- Made demo queue discovery honor `limit` and `offset`, so every classic queue,
  job, DLQ, and log page can discover all demo queues without a malformed-page
  failure.
- Serialized S3 backup status, object-list reads, manual refreshes, backup and
  restore operations through one coordinator for Bunqueue's single-operation
  runner; each queued snapshot and mutation now owns an immutable server/agent
  identity and is discarded on retarget or unmount, eliminating cross-target
  restores, polling races, false concurrency errors and duplicate messages.

## [0.0.37] - 2026-08-15

### Added

- Added the runtime `BASE_PATH` mount for all-in-one reverse-proxy deployments,
  including prefixed SPA navigation, assets, API traffic and agent operations.
- Added explicit `BUNQUEUE_MANAGED=0` attach-only status for brokers supervised
  by systemd, Docker or Kubernetes.

### Changed

- Aligned the installed client, managed start command, E2E matrix, demo data,
  operator copy and contract documentation with Bunqueue 2.8.59; the dashboard
  now requires Bun 1.3.9 or newer to match that release.

### Fixed

- Preserved the anti-SSRF target pin when `/api` is mounted below `BASE_PATH`,
  so Flow, Workflow, Queue operations and Backup routes remain usable.
- Migrated the historical persisted `/api` default to the active runtime mount
  while preserving explicitly saved custom server URLs.
- External mode now rejects lifecycle/config changes and stopped-only backup
  restores with HTTP 409 before any process, body or backup side effect.

## [0.0.36] - 2026-08-04

### Added

- Completed the Temporal-style Workflow operator console with distinct
  Overview, Job Flows, Executions, Waiting & Signals, Compensation, and Archive
  workspaces; live handler discovery; execution start/recovery/signals; saga
  decisions; bounded archive/cleanup; master-detail history and payload views;
  operational pagination; and shareable URL state.
- Exposed all five Bunqueue 2.8.57 `FlowProducer` creation contracts,
  broker-native `getFlow`, parent results, fourteen safe Flow Job inspections,
  twelve acknowledged mutations, and bounded `waitUntilFinished` through a
  target-pinned agent adapter.
- Added live Queue SDK operations for global rate/concurrency/TTL/saturation,
  deduplication ownership and removal, terminal metrics, and lifecycle-journal
  retention.
- Added operational S3 configuration, status, listing, on-demand backup, and a
  stopped-server, snapshot-confirmed restore using the exact installed Bunqueue
  backup implementation.
- Added real end-to-end validators that start disposable Bunqueue 2.8.57
  servers and exercise Flow, Workflow, and Queue SDK contracts in the canonical
  quality gate, plus an installed-tarball smoke that starts the published bin
  outside the repository and probes the SPA, agent, and same-origin bridge.

### Changed

- Pinned `bunqueue` to the current latest release, 2.8.57, and aligned runtime
  queue name, concurrency, authentication, progress objects, timeouts, metrics,
  diagnostics, demo fixtures, API mapping, and operator copy with its contracts.
- Introduced feature slices with domain, application ports, infrastructure
  adapters, and injected UI repositories; split production and test modules so
  every TypeScript/TSX file is at most 300 lines, enforced by CI.
- Reworked Workflow and Job Flow interaction density, state badges, timelines,
  DAG inspection, retention controls, and focused master-detail layouts into a
  cohesive dark operator console.

### Fixed

- Fixed Workflow lists stopping at 25 records, incomplete Overview attention
  counts, frozen/incorrect waiting duration, ambiguous active-store cleanup,
  hidden stale-detail errors, missing void-command receipts, and retargeted
  command results.
- Fixed Flow results and errors surviving an input, operation, target, or limit
  change; every panel now clears on start and publishes only to the request
  identity that created it.
- Fixed standalone backup recursion by embedding a dedicated worker entrypoint;
  shared persistent agent runtimes now close once, restore holds an atomic
  stopped-server lease, and Workflow reads follow the running data path.
- Fixed maximum Flow waits being cut off by generic transport deadlines and
  made object progress follow Bunqueue's numeric-progress plus JSON-message
  wire contract.
- Fixed the no-network demo so every Queue SDK limit, deduplication, metrics,
  and event-journal operation uses an isolated stateful backend instead of
  escaping to the local agent port.
- Fixed a stop/restart race that could admit a delayed Workflow command after
  the Engine was closed; process transitions and command admission now share a
  lifecycle gate and reject requests prepared against an obsolete generation.
- Fixed connection retargets so pending Flow and Workflow results are scoped to
  an opaque URL/server-token/agent-token epoch, including A→B→A changes, without
  exposing credentials.
- Fixed failed Workflow Engine closes so the owned Engine remains available for
  an idempotent retry, and reject malformed Bunqueue S3 status/list output at
  both the agent and presentation boundaries.
- Fixed the npm publish closure to include every module imported by the
  standalone entrypoint; the packed 0.0.36 executable is now exercised from a
  clean temporary consumer before release.

### Security

- Added one DRY streaming JSON reader with pre-parse byte limits, strict
  `Content-Length`, fatal UTF-8 decoding, and endpoint-specific caps across
  Flow, Workflow, Queue, backup, config, and database query routes.
- Agent-side SDK operations now reject stopped servers and any target that does
  not exactly match the locally managed Bunqueue port, including `/api` proxy
  misconfiguration; inherited auth tokens are trimmed and consistently scoped.

## [0.0.35] - 2026-08-04

### Added

- Added Bunqueue v2.8.57 first-class job names to single enqueue, clone,
  scheduler creation, job lists, queue details, DLQ views and the inspector.
- Added a dedicated Workflow menu area with Overview, Job Flows, Executions,
  Waiting & Signals, Compensation and Archive sections for durable steps, decisions,
  nested runs and saga rollback outcomes, backed by a bounded read-only
  MessagePack/SQLite agent adapter.

### Changed

- Updated the verified server contract and demo fixtures from Bunqueue v2.8.55
  to v2.8.57, including cron `jobName` and embedded job `returnvalue` /
  `failedReason` fields.
- Server Control now starts the verified Bunqueue 2.8.57 release by default via
  `bunx bunqueue@2.8.57 start`; `BUNQUEUE_START_CMD` still overrides it.
- Job Inspector now uses the terminal result embedded by v2.8.57 and falls back
  to the legacy result endpoint only when connected to an older server.

## [0.0.34] - 2026-08-03

- Fixed the GitHub Pages demo queue-summary fixture to include the v2.8.55
  `prioritized` counter, restoring Overview, Queues, Jobs, Metrics, Usage and
  queue-action preflights under the production fail-closed payload parser.

## [0.0.33] - 2026-08-03

A production-readiness audit aligned every dashboard control and response shape
with Bunqueue v2.8.55, exercised the complete route surface through integration
tests and local HTTP smoke checks, and expanded the regression suite substantially
beyond its previous 314 tests.

### Security
- Hardened the standalone `/api` and `/agent` bridges against cross-origin
  mutations, DNS rebinding, untrusted proxy headers, and remote operation
  without an explicit token. Agent and Bunqueue bearer tokens are independently
  scoped and are no longer persisted in browser storage.
- Made the all-in-one `/api` proxy fail closed for every LAN/proxied request:
  `BUNQUEUE_TOKEN` is now mandatory there and is checked before Bunqueue is
  contacted, including for Origin-less clients such as `curl`.
- Added request deadlines, response-shape validation, strict `{ ok: false }`
  handling, and credential correlation so stale 401 responses cannot reopen an
  authentication prompt or retarget a newer session.
- Made the SQLite inspector fail closed on unsafe queries, exact for 64-bit
  rowids, bounded in worker concurrency, and safe against CSV formula injection.
- Upgraded and pinned the dependency/tooling surface, added frozen-install and
  high-severity audit gates, and hardened CI, release, Docker and Pages workflows.

### Added
- Complete v2.8.55 job inputs across single, bulk and cron forms, including
  retry/backoff, priority, delay, timeout, TTL, tags, groups, deduplication,
  cleanup policies and safe interval repeats.
- Queue Control support for every state bucket, explicit desired-state rate
  duration/TTL and concurrency writes, stall configuration and DLQ policy.
- Flow integrity diagnostics for malformed snapshots, missing backlinks, real
  dependency cycles, failed nodes and bounded/truncated graphs.
- Honest loading, stale, degraded and unavailable states across dashboard,
  metrics, alerts, activity, diagnostics, storage and control pages.
- Route titles, nested-scroll restoration, accessible dialogs/focus traps,
  responsive navigation and a connection badge shared by the application shell.

### Changed
- Flows now follow Bunqueue's canonical topology: structural children present
  in both `childrenIds` and `dependsOn` render once, parent resolution supports
  the full 100-level limit, and `waiting-children` is a first-class state.
- Queue discovery reads every bounded 500-item page and fails closed if the
  non-snapshot upstream list changes, overlaps or becomes malformed mid-read.
- Demo startup is lazy, idempotent and reversible; its fixtures now mirror the
  exact v2.8.55 response and flow shapes.
- Database full-table CSV now comes from one agent-side SQLite read snapshot,
  preserving the selected sort/filter without client pagination. Responses are
  capped at 200,000 rows or 16 MiB on complete-record boundaries, expose
  validated row/byte/cap metadata, and neutralize spreadsheet formulas; demo
  mode serves the same raw CSV contract. Browsed pages bind count and rows to
  one read snapshot, while an open detail drawer stays pinned to its row.
- Pollers, streams, alerts and throughput samplers now isolate data by server,
  token, route generation and component lifetime.
- Single and bulk enqueue validate and send the same captured JSON
  representation, so mutable getters or root `toJSON()` hooks cannot change
  repeat, ID, dependency or forbidden topology fields after the safety checks.
  Bulk transport is additionally capped at 10,000 jobs and a measured 64 MiB
  envelope before aggregate serialization; repeated Count submissions can no
  longer turn a valid 10 MiB per-job payload into a browser OOM.
- Classic Jobs keeps its target and bearer immutable for each cancellable
  fan-out, and requires a specific queue when more than 100 are discovered
  instead of issuing up to 10,000 list requests every 15 seconds.
- Flow-unsafe mutations now fail closed: Cancel, Drain, Clean, Obliterate,
  every DLQ retry, completed-job requeue, Purge and auto-retry are unavailable.
  The separate DLQ GET + retry POST has no atomic job-generation/topology
  precondition, while completed requeue does not rebuild flow dependencies.
- DLQ `maxAge` and `maxEntries` are read-only and omitted from dashboard writes:
  v2.8.55 can immediately evict or later expire a flow child without an atomic
  reverse-dependency check.
- Cron creation is labelled and confirmed as the upstream last-writer-wins
  upsert it actually is; write-only limiter controls use complete desired-state
  confirmations and timestamped receipts instead of implying readable state.

### Fixed
- Removed executable Queue Control deletion paths that no dashboard-side check
  can make flow-safe; the disabled controls explain the upstream contract gap.
- Fixed custom-id inspection to resolve the authoritative live job state and
  canonical internal id without duplicate requests or incorrect action gates.
- Fixed stale async responses overwriting another queue/server, post-unmount
  state updates, same-name config saves surviving a server retarget,
  double-submit races, swallowed partial failures and factual empty/healthy
  claims after failed requests.
- Fixed alert-rule capacity/sanitization failures being silently discarded and
  zero-sample or unavailable metrics being reported as an all-clear state.
- Fixed same-tick Copilot submissions sharing/overwriting turn cancellation;
  one atomic turn lease now owns provider streaming, confirmations and every
  tool request through Stop.
- Fixed AlertEngine mixing queue pages, summaries and overview data across a
  Settings retarget; one cancellable URL+bearer snapshot now owns a full tick.
- Fixed benchmark telemetry relabelling a run after a server retarget, bulk-file
  last-reader-wins races, pre-parse job-data bounds, and incomplete classic DLQ
  and Activity queue discovery beyond the first 500 queues.
- Fixed opaque Flow lookups for percent, bracket and pipe job IDs while rejecting
  encoded WHATWG dot segments, and made Flow job data read-only so a full-payload
  update cannot erase Bunqueue's reserved topology metadata.
- Fixed Cron data validation to enforce the shared pre-parse UTF-8 budget, and
  kept valid large Bunqueue stacktraces inspectable through a bounded UI preview.
- Fixed invalid/oversized SSE replay IDs poisoning every reconnect, and actively
  cancelled stdout/stderr readers whose exited process left inherited pipes open.
- Propagated browser disconnects through the embedded agent and Bunqueue API
  bridges so abandoned reads and exports release their in-flight work promptly.
- Fixed malformed-success handling, unsafe numeric coercions, pagination drift,
  mobile overflow/focus issues, classic-page links and incomplete demo routes.
- Updated deployment, API mapping, security, operations and feature guides to
  describe the verified v2.8.55 behavior and production constraints.

## [0.0.32] - 2026-07-23

An adversarial audit pass: every module was read against the invariants it
assumes, each suspected defect was challenged by an independent reviewer before
being accepted, and 92 confirmed bugs were fixed with regression tests. The
suite grew from 170 to 314 tests. 21 further claims were examined and rejected
as misreadings rather than "fixed" — the notes below only list real defects.

### Security
- **The standalone binary no longer hands the LAN a process spawner.** With
  `BIND_ADDR=0.0.0.0`, `scripts/serve.ts` bridged `/agent/*` to the control
  agent on the public listener. The agent's Origin gate deliberately allows
  Origin-less callers (curl, local tooling) and its DNS-rebinding Host gate was
  switched off on non-loopback binds, so any host on the network could `PUT
  /agent/control/config` and then `POST /agent/control/start` — unauthenticated
  remote process execution. The bridge is now mounted on a non-loopback bind
  only when the operator opts in with `AGENT_TOKEN` (recommended: it gates every
  mutation) or `AGENT_ALLOW_REMOTE_CONTROL=1`; otherwise it answers 403 and the
  boot log says what to set. Loopback behaviour is unchanged.
- **The `/api` proxy in the standalone binary gained an Origin gate**, closing
  drive-by CSRF into bunqueue's admin API, and the loopback agent listener now
  always keeps its Host allowlist regardless of how the dashboard is bound. The
  gate compares the request's *host* rather than its full origin, so a
  TLS-terminating reverse proxy — where the browser sends `https://…` and the
  binary only ever sees `http://…` — does not 403 every mutation while
  read-only GETs keep working. A `Host`-rewriting proxy additionally needs
  `TRUST_PROXY=1`: `X-Forwarded-Host` is ignored by default, since a direct
  caller could otherwise pair its own `Origin` with a matching forwarded host
  and declare itself same-origin. Note `AGENT_TOKEN` gates mutations only;
  reads stay open (see `docs/known-issues.md`).
- **The dup-column recovery path could execute a trailing statement.** The new
  code that disambiguates colliding output column names built its TEMP VIEW
  with `db.run()`, which executes *every* statement in the string, while the
  read-only allowlist inspects only the first keyword — so
  `SELECT 1 a, 2 a; VACUUM INTO '/tmp/x'` reached a readonly connection as an
  arbitrary file write, and an `ATTACH` + view redefinition as an arbitrary
  SQLite read. It now uses `db.query().run()`, which compiles only the first
  statement. Introduced and fixed within this release; covered by a regression
  test.
- **Copilot confirmation cards can no longer be crossed.** `uid()` fell back to
  `Date.now()` whenever `crypto.randomUUID` was unavailable — which is exactly
  the case on a plain-HTTP LAN origin, the way this dashboard is usually served.
  Two ids minted in the same millisecond collided, so approving a harmless tool
  could run a destructive one's resolver (or destroy it, wedging the panel).
  Both `copilotStore.ts` and `copilot/tools.ts` now use a collision-free id.

### Fixed
- **Control agent — process lifecycle.** `start()` during an in-flight `stop()`
  spawned a second bunqueue process with both left running; it now waits out the
  stop and re-checks. A bad `command` no longer strands a dead pid or wedges the
  status at `starting` (validation moved ahead of the state mutation). The log
  reader's line buffer is capped, so a child that never emits a newline can no
  longer grow the agent's heap without bound. `extraEnv` is spread *before* the
  injected ports, so the status snapshot and health probe can't report ports the
  child isn't using. SIGINT/SIGTERM now latch a shutdown instead of racing an
  in-flight `restart()` into an orphaned child.
- **SQLite inspector.** A query that outran the timeout was reported as aborted,
  but `terminate()` cannot preempt a synchronous `sqlite3_step`: the thread kept
  burning a core, unaccounted, one per request. Worker threads are now counted
  and capped, a slot is released only when the thread really exits, and the
  message says the query was abandoned rather than killed. Colliding output
  column names (`SELECT a.id, b.id`, any self-join) silently dropped a column
  and showed another's value — they are now disambiguated. `contains` filters
  escape LIKE metacharacters (`%` matched every row), integers beyond 2^53 keep
  their value instead of rounding, non-finite offsets are clamped instead of
  surfacing a raw SQLite error, and a missing database returns 404 like every
  other `/db/*` route.
- **HTTP clients.** `bq` and `api` requests had no deadline, so a single hung
  socket permanently stopped a page's poll loop; both now carry an overridable
  30s timeout. A 2xx with an empty or non-JSON body no longer throws a bare
  `SyntaxError`, `storage()` tolerates a degraded `{ok:false}` payload, and a
  401 from a request issued with the *previous* token no longer re-locks the
  auth gate right after a correct token was entered.
- **SSE.** A failed connect no longer leaks its unread body, and an idle
  deadline replaces the previous behaviour where a half-open socket stayed
  "connected" forever.
- **Alerts.** A failing metrics source made the page assert "all clear" while
  the breach was still live; the last known breach is now re-published instead.
  The cooldown defers a notification instead of dropping it, so a rule that
  clears and re-breaches is notified again. The DLQ metric pages past the first
  500 queues, deleting a rule while the server is unreachable no longer leaves
  its row triggered forever, and simultaneous alerts collapse into one toast
  rather than evicting each other before rendering.
- **Polling and live data.** `useThroughputSeries` validated the `/dashboard`
  body only after committing it (a malformed payload crashed MetricsPro), its
  depth trend was a per-sample slope labelled per-second, it spliced two servers
  into one chart when the target changed, and it swallowed every failure so
  zeros read as live data. `useActivityStream` surfaces a persistent SSE failure
  instead of retrying it silently forever, and its throughput window uses a
  monotonic clock so a backward clock step can't freeze pruning.
- **Formatting.** `formatBytes` printed "1024.0 KB" just below the next unit and
  `formatCompact` printed "1000.0K"; both promote on the rounded mantissa now.
  `formatUptime` rendered "-1d -1h -1m" for a clock-skewed negative. `toCsv`
  dropped a data row whose cells were all empty. A cycle in a flow graph
  collapsed the whole downstream layout instead of just the cycle. An
  unsatisfiable-but-valid cron expression (e.g. Feb 30) froze the render thread
  for ~450ms per keystroke; the search is now bounded by a calendar horizon.
- **Job and queue pages.** A failed result fetch was rendered as the factual
  claim "No result stored for this job", and a mutation that succeeded was
  reported as failed when only the follow-up reload errored. Job logs gained a
  generation guard (a stale read erased a just-added line). The Flows viewer
  reported a partial graph as complete when node fetches failed, and its buttons
  now single-flight. Diagnostics pings are no longer last-to-finish-wins. The
  destructive Clean confirm describes the values actually sent. Config forms no
  longer strand on a value the server never received.
- **Job creation.** Queue names, cron names and webhook URLs were validated
  trimmed but submitted raw, silently creating phantom queues and undeliverable
  webhooks. Bulk import now reconciles created against submitted instead of
  reporting an unqualified success, warns about option values it cannot
  transmit, and reports NDJSON parse errors on the right line.
- **Benchmark.** `percentile()` was off by one rank, so short runs reported
  p50 == p95 == p99 == max. "Clean queue" reported "0 jobs remain" while waiting
  and completed jobs were still there, and the Run button stayed enabled during
  a clean, letting it delete the run's own jobs.
- **Database inspector.** The CSV escaper missed the leading TAB/CR
  formula-injection triggers its sibling handles, the export could silently
  no-op (object URL revoked in the same task as the click), the row-detail
  drawer showed a previous row's values after the poll re-indexed the page, and
  `pretty()` altered plain string cells by round-tripping them through JSON.
- **Demo mode.** A failed demo-chunk load rendered demo chrome with no shim
  installed, so every request silently hit the real network; it now falls back
  visibly. The demo `/db/*` fixtures no longer contradict themselves.

### Changed
- **Coverage floors are enforced on the logic layer** (non-`.tsx`) and raised to
  71% lines / 66% functions, up from 70% / 58%. A JSX module lands in the lcov
  denominator merely by being *imported*, so pulling one helper out of a
  1100-line page component swung the total by tens of points while coverage of
  real logic rose — the metric tracked test *scope*, not tested *behaviour*.
  This is a genuine narrowing, not a cosmetic one: the all-scope figure is now
  ~24 points lower than the enforced one (React components are largely
  uncovered by unit tests), and it is logged on every run so the gap stays
  visible. `agent/manager.ts` is additionally excluded from the *line* total —
  Bun reports 82% function coverage but ~5% line coverage for it, marking lines
  uncovered that provably execute; its functions still count. A malformed lcov
  now fails the check instead of passing it with `NaN`.
- `queryWithTimeout` accepts an injected worker factory so its accounting is
  testable without spawning a real thread (a real `Worker` aborts the runtime
  once happy-dom's globals are installed by the DOM suites).
- **Bulk inserts, drains and obliterates get a 5-minute deadline** instead of
  the default 30s. Aborting them is worse than waiting: the server has usually
  committed the write, so a timeout invites a resubmit that duplicates every
  job without a `jobId`/`uniqueKey`.
- A child that ignores `SIGKILL` no longer wedges the manager: the post-kill
  wait is bounded, so `start()` — which now waits out an in-flight `stop()` —
  cannot hang forever behind an unreapable process.

## [0.0.31] - 2026-07-20

### Fixed
- **Classic pages now follow the current bunqueue API contract.** Storage reads
  the nested `data` payload, DLQ rows use their nested job and attempt records,
  job names come from payload data, durations use the current timestamps,
  uptime is converted from milliseconds, queue totals are global rather than
  page-local, and log rows identify their event.
- **Classic job actions no longer silently fail or offer invalid cancellation.**
  Cancellation is state-gated and surfaces request failures, while queue
  discovery refreshes periodically.
- **Standalone database queries retain their five-second safety timeout.** The
  query worker is embedded as a second executable entry point on local and
  release builds; worker startup failures can no longer fall back to a blocking
  synchronous query.
- **Dependency audit is clean.** VitePress and Vite were upgraded to versions
  that remove the vulnerable transitive Vite/esbuild packages.
- Updated the architecture, API mapping, page guide, deployment snippets, and
  known-issues documentation to match the corrected behavior.

### Changed
- **Copilot provider SDKs load on demand.** The Copilot panel's minified lazy
  chunk drops from about 685 kB to 182 kB, with unused providers split into
  separate chunks.
- Documentation builds now isolate Node's local-storage state and suppress the
  known lazy Mermaid/VitePress chunk warning while preserving bundle checks.
- Added regression coverage for database queries through the disposable worker.

## [0.0.30] - 2026-07-05

### Fixed
- **Cron preview accepted the wrong month for named months.** The live schedule
  preview rejected `jan` as invalid and shifted every other month name one early
  (`feb` previewed January, `dec` previewed November) — a 0-indexed month table
  against cron's 1-based months. Names now resolve correctly (jan=1 … dec=12).
- **The Job Inspector could save an edited payload to the wrong job.** Editing
  the Data field, then looking up a different job with a byte-identical payload,
  kept the unsaved edit and let Save write it to the new job. The editor is now
  keyed per job id.
- **The Database inspector kept a stale filter across table switches.** Choosing
  a filter column/value on one table then switching to another left the old
  inputs in place, causing a "no such column" error or a silent wrong-table
  filter; the filter bar now resets per table.
- **Queue Control's config forms vanished silently when their load failed.** A
  failed stall/DLQ-config fetch removed the whole form with no message; it now
  shows a retry card, matching Queue Detail.
- **A save then immediate re-edit of a queue's stall/DLQ config was clobbered**
  by the save's own echo on the next poll. The form now recognizes its own
  just-saved value and preserves the re-edit.
- **CSV export from the Database inspector** now quotes a bare carriage return
  (which was splitting a row) and neutralizes spreadsheet formula injection on
  text cells (a value starting with `= + - @`), while keeping real numbers numeric.
- **A queue with no processed jobs showed an error rate of "0.00%"** instead of
  "—" (0% from zero data is a claim, not a measurement).
- **Bulk job actions no longer overstate the confirm count.** A mixed-state
  selection now confirms and acts on only the eligible rows.
- **The backoff preview no longer implies a delay before a job's first run**
  (attempt 1 is the initial execution — backoff applies only to retries).
- **Duration and latency readouts no longer render "1000ms"** where rounding
  tipped a value to a full second; they show "1.0s" / "1.00s".
- **The DLQ retry/purge failure toast** read "Retri failed" / "Purg failed"; it
  now reads "Retry failed" / "Purge failed".
- **The live activity stream** splits SSE frames on the earliest boundary, so a
  mixed CRLF/LF stream can't merge two events into one.
- **Copilot:** stopping a turn before its first token no longer leaves a
  permanent "Thinking…" bubble, and a stopped turn's late teardown can no longer
  cancel a newly-started turn's confirmations or release its busy lock.
- **Demo mode** (`?demo` / `#demo` local preview) no longer loses its call-to-action
  and the Flows default graph after the first navigation drops the query string.

### Changed
- **Shared `ConfigLoadError`** extracted to the config-forms module so Queue
  Control and Queue Detail render one component.
- **The Database row-detail drawer** fetches each truncated cell once instead of
  re-fetching every truncated cell on every 6s poll.
- Added regression tests (cron month names, duration/latency rounding, SSE frame
  boundaries). The one remaining Biome warning (`useActivityStream` effect deps)
  is now a documented intentional-reconnect ignore, so `check` is fully clean.

## [0.0.29] - 2026-07-04

### Changed
- **Queue detail: "Recent jobs" now sits above "Jobs by priority."** Recent
  activity reads first, with the priority histogram directly beneath it.

## [0.0.28] - 2026-07-04

### Fixed
- **Docs hero subtitle now centered.** VitePress's prose paragraph styles reset
  the alignment the hero inherits, so the intro paragraph rendered left-aligned
  under the centered heading; pinned `text-align: center` on it.

### Added
- **Per-priority histogram on a queue.** Queue detail now charts how many waiting
  jobs sit at each priority level, so you can see at a glance whether high-priority
  work is starving the rest. The data already shipped in the queue payload and was
  being dropped.
- **Memory tools in Diagnostics.** A "Compact (GC)" button forces a garbage
  collection + internal compaction and reports the freed RSS; a "Heap statistics"
  panel loads the `bun:jsc` breakdown (object counts + top object types) on demand
  for leak hunting; and a copyable Prometheus scrape URL for Grafana/Alertmanager.
- **Set job progress.** The Job Inspector can now set an active job's progress
  (0–100), which also refreshes its stall heartbeat and fires a `job.progress`
  webhook. Added `setJobProgress`/`gc`/`heapStats`/`prometheusUrl` to the client.
- **Advanced enqueue options.** Add Job exposes tags, a group id, a dedup unique
  key, job dependencies, and a backoff strategy (flat / fixed / exponential).
- **Advanced cron options.** Create-schedule exposes a max-executions cap, run-
  immediately, skip-missed-on-restart, and per-spawned-job options (max attempts,
  backoff, timeout).

## [0.0.27] - 2026-07-04

### Added
- **Social/OG cards on the live demo.** The demo is the project's most-shared
  link but shipped with only a `<title>`, so it unfurled as a bare, image-less
  link on Twitter/Slack/Reddit/LinkedIn. `index.html` now carries a meta
  description, canonical, Open Graph and Twitter `summary_large_image` tags, and
  the OG image is served from the app root.
- **Demo-mode conversion CTA.** In the hosted demo the sidebar now shows a small
  prompt with a copy-to-clipboard `bunx bunqueue-dashboard`, a Star-on-GitHub
  button, and a Docs link, so a wowed visitor has a path to install instead of a
  dead end. Hidden outside demo mode.

### Changed
- **Sharper positioning.** README and docs hero now lead with the one ownable
  differentiator ("the only queue dashboard that also runs the server"), gloss
  what bunqueue is (a fast, Redis-free, Bun-native job queue) for cold visitors,
  and name who it's for.
- **Richer npm discoverability.** Expanded `package.json` keywords with the
  high-intent terms people actually search (`bullmq-alternative`,
  `queue-dashboard`, `job-queue-ui`, `dlq`, …) and pointed `homepage` at the
  live demo instead of a README anchor.

## [0.0.26] - 2026-07-04

### Fixed
- **DLQ Control entries table clipped its action column on mobile.** The wrapper
  used `overflow-hidden` (unlike every sibling table), so at ~390px the Retry and
  Inspect buttons were cut off with no way to scroll to them. It now uses
  `overflow-x-auto` and scrolls horizontally, matching the DLQ/Jobs tables.
- **iOS Safari zoomed the page when focusing a form field.** The fluid rem type
  scale put inputs/selects/textareas under 16px on phones, which triggers
  Safari's zoom-on-focus. Controls are now pinned to 16px below the `sm`
  breakpoint (this also makes the small JSON/data editors legible on mobile).
- **The Copilot launcher covered the bottom row on scrolled pages.** The fixed
  button overlapped pagination "Next" and last-row content; the main scroll area
  now reserves bottom padding so nothing hides behind it.

### Changed
- **Mobile nav drawer is now accessible.** Opening it moves focus into the
  drawer and traps Tab within it, closing restores focus to the opener, page
  content behind the overlay no longer scrolls, and the hamburger exposes
  `aria-expanded` / `aria-controls` to assistive tech.
- **Docs prose reads naturally.** Replaced em-dash punctuation across the docs
  site with commas and plain sentences (landing, pages, known-issues, agent,
  quickstart, deploy guides).

## [0.0.25] - 2026-07-04

### Fixed
- **"Open the live demo" did nothing on the docs site.** The demo app lives on
  the same origin as the docs (different path prefix), so VitePress's SPA
  router intercepted the click and silently no-op'd. All demo links now open
  in a new tab (`target="_blank" rel="noreferrer"`), which the router leaves
  alone — and is the right behavior from docs to app anyway.

### Changed
- **UI/UX pass across every section** (from a four-auditor review of all 24
  pages; ~49 fixes). Highlights:
  - **Overview**: primary health row (Error Rate / Failed / DLQ) separated
    from secondary throughput cards; Queue Health sorts worst-first; the
    activity feed distinguishes connecting / idle / disconnected; the stale
    banner shows "last updated Xs ago".
  - **Queues**: sortable columns; queue→DLQ links keep the queue context
    (`/dlq?queue=`); Jobs and DLQ selections sync to the URL (shareable,
    back-restorable); "queue not found" links back; config cards show a
    Retry instead of vanishing on a failed fetch.
  - **Logs**: Follow/Pause with "N new" resume counter, failure reasons shown
    on failed events, job IDs linked + copyable, absolute time on hover.
  - **Alerts**: per-metric threshold units (%, ms, jobs), channel routing
    honestly marked "in-app only", queue disabled for global-only p99,
    guidance when notifications are blocked.
  - **Control**: stop/restart confirms state the blast radius (live TCP/WS
    counts); DLQ purge requires typing the queue name; Benchmark confirms the
    target queue + server before enqueuing real load; Job Inspector shows the
    error first on failed jobs, de-duplicates the Data card and puts actions
    first on mobile; Enter submits the server config and inline job actions;
    webhook URLs validated; optimistic webhook toggle.
  - **Management/shell**: honest S3 wording ("Check server storage", "Local
    draft"); Settings tests the values as typed and each token has its own
    show/hide; Database drawer is a real dialog with focus management and
    exports also toast; Copilot declares its data egress, closes on Escape
    and announces streamed replies; command palette reachable on mobile.
  - Charts gained y-scale labels and screen-reader summaries; inline action
    results announce via `role="status"`; table headers carry `scope="col"`.

## [0.0.24] - 2026-07-04

### Fixed
- **Landing page buttons/links dead on GitHub Pages.** The new landing used
  raw-HTML `href="/…"` anchors, which VitePress does not rewrite with the
  site base (`/bunqueue-dashboard/docs/`) — every internal button/card/tile
  pointed outside the site. All internal raw anchors are now relative, and
  the tour video resolves through `withBase()` (raw `src` attributes aren't
  base-rewritten either). Verified by building with the Pages base locally
  and clicking through.

## [0.0.23] - 2026-07-04

### Fixed
- **The live demo now has data on every page.** A full click-through of demo
  mode found and fixed the gaps: Workers was empty (three synthesized workers
  with now-relative last-seen, active/stale mix); DLQ entries had reason
  "unknown" and no error (now realistic timeout / max-attempts failures, and
  the per-queue reason stats match); the webhook showed 0/0 deliveries (now
  42/3 with a last-triggered time); Queue Control's Stall-detection and
  DLQ-policy cards never rendered (`/stall-config` and `/dlq-config` are now
  answered); Job Inspector logs were empty and mis-shaped (`{data:{logs}}`
  with sample lines); and the Jobs Explorer read the wrong query param
  (`state` vs the client's `states`), so status tabs did nothing and every
  queue but `emails` was empty — jobs are now filtered by the requested
  states and retagged per queue, so all four queues are browseable.

### Changed
- **Docs landing page redesigned** as a single-page product landing: keyword
  hero with a clickable window-framed screenshot that opens the live demo, an
  honest fact strip (MIT · zero-dep npm · 5-platform binaries · Docker),
  a numbered 12-card feature inventory (each linking its guide page), the tour
  video, an 8-tile "everything you can drive" grid, a 4-step get-running
  process with real UI screenshots, install tabs (npm / binary / Docker /
  source), and an 8-question FAQ with verifiable answers. Works in light and
  dark, responsive, built on VitePress theme tokens.

## [0.0.22] - 2026-07-04

### Added
- **Hook tests (23 new tests).** The four data hooks are now covered by real
  behavioral tests, rendered through a minimal in-repo hook harness
  (`test/domSetup.ts`: happy-dom document + `react-dom` root under `act()` — no
  testing-library dependency):
  - `usePolledData` — initial load, self-scheduled re-polls, render stability
    on unchanged payloads (same data reference), error set + clear on recovery,
    the generation guard dropping a stale in-flight result after a deps change,
    `refetch()`, and unmount stopping the loop.
  - `useActivityStream` — driven end-to-end through the real `sse.ts` parser
    via a mocked fetch stream: handshake → connected, newest-first ordering
    through the 150 ms flush, status/counter mapping, the 250-event ring cap,
    and the 2 s reconnect after a clean stream end.
  - `useThroughputSeries` — immediate first sample (series + `latest` + summed
    depth), swallowed transient failures; plus pure `depthTrend` cases
    (draining/accumulating/steady, dead band).
  - `useAlertEngine` — breach + single toast, edge-triggered no-re-notify, the
    skip-tick-when-overview-is-down policy (no false `<`-rule trips), per-source
    null metrics on partial failure, queue-scoped and `p99_latency` resolution,
    and the idle no-rules path (zero polling).
- `happy-dom` (dev-only) provides the DOM; the published package stays
  zero-dependency.

### Changed
- **Coverage floors raised** to lines ≥ 70% / functions ≥ 58% (from 62%/55%),
  matching the new measured totals (72.7% / 60.3%).

### Fixed
- **Release publish race.** `release.yml`'s asset globs overlapped
  (`bunqueue-dashboard-*.zip` and `bunqueue-dashboard-v*` both matched the
  zip), so the same asset was uploaded twice concurrently — the race broke the
  first v0.0.22 publish (draft left without the zip) and duplicated the zip
  line in every release's `SHA256SUMS`. The globs are now disjoint
  (`bunqueue-dashboard-v*-*` matches only the platform binaries).

## [0.0.21] - 2026-07-04

### Added
- **Unit tests for the core API client (`lib/bq.ts`).** The transport layer's
  contract is now pinned by tests: error mapping (HTTP errors, non-JSON bodies,
  empty/204 responses, invalid JSON), the HTTP-200-`{ok:false}` throw convention
  and `health()`'s opt-out, server-vs-agent auth-header scoping, the scoped
  `auth:required` event on 401, and URL/body construction for representative
  endpoints (encoding, `{limit}`/`{concurrency}` shapes, optional bodies).
- **Aggregate test-coverage floor in CI.** `bun run test:coverage` runs the
  suite with coverage and `scripts/check-coverage.ts` enforces a floor on the
  lcov totals (lines ≥ 62%, functions ≥ 55%), so overall coverage can only go
  up. (Bun's own `coverageThreshold` is applied per file, which a single
  legitimately low-coverage module would fail regardless of the aggregate.)

### Changed
- **`/cron-manager` now redirects to `/cron`.** The two routes served the same
  `CronManager` page; the alias is kept as a redirect so old bookmarks keep
  working.
- **Docs caught up with the shipped app.** `CLAUDE.md`'s layout and
  `docs/pages.md`'s route/page tables now document every routed page —
  Benchmark, Flows, MCP guide, QueuesOverview, QueueDetailPro, Bulk Add, the
  demo-mode fetch shim, the Copilot assistant, the client-side alert engine —
  and no longer claim Alerts is unrouted.

## [0.0.20] - 2026-07-03

### Changed
- **DLQ Control redesign.** The single-queue DLQ page is now a proper triage
  surface: a 4-card summary (entries + top failure reason, distinct failure
  types, pending auto-retries, oldest entry age), a page-scoped reason filter and
  job-ID search, clickable + copyable job IDs, one-click CSV export, toast
  feedback on retry/purge, and **expandable rows** that reveal each entry's full
  error and per-attempt failure history. (Distinct from the cross-queue `/dlq`
  dashboard, which stays the fleet-wide view.)

## [0.0.19] - 2026-07-03

### Added
- **Pro queue drill-in.** Clicking a queue in the Overview / Queues list now opens
  a route-param-driven Pro page (`/queues/:name` → `QueueDetailPro`) with live
  counts, a backlog-depth sparkline + draining/accumulating trend, the full
  lifecycle/limits/stall/DLQ-policy controls (reused from Queue Control),
  **obliterate**, recent jobs, and jump-off links to the queue's Jobs and DLQ.
  The classic detail page stays reachable at `/queues-classic/:name`.
- **Global toast system.** A durable, cross-page action-feedback surface
  (`toastStore` + `<Toaster/>` mounted in the layout). Mutating actions across the
  Pro pages now raise a toast that survives navigation (a fire-and-leave bulk
  action is still confirmed after you move on), alongside the existing inline
  feedback.
- **Threshold alerting + desktop notifications.** The previously-unreachable
  **Alerts** page is now routed and in the nav, and a client-side engine
  (`useAlertEngine`, mounted app-wide) evaluates the enabled rules against live
  metrics, raising an in-app toast and — once you opt in — a browser
  desktop notification on each fresh threshold crossing (edge-triggered, with a
  per-rule cooldown). Delivery channels (email/webhook/slack) still need your own
  backend; the browser evaluation runs while any tab is open.
- **Bulk-import distinct jobs.** A new **Bulk Add** page (`/jobs/bulk-add`) imports
  many *different* jobs at once from a pasted JSON array, NDJSON, or an uploaded
  file (Add Job's Count field only replicates one identical payload).
- **Clone a job.** The Job Inspector can now open Add Job pre-filled from an
  existing job's queue/data/options, to tweak and enqueue a fresh job without
  disturbing the original.
- **Schedule at an absolute time.** Add Job gained a **Run at** datetime picker that
  derives the delay, so you no longer hand-compute milliseconds.
- **Copy / download job JSON.** The Job Inspector's Data and Result cards have
  copy + download controls, plus a header **Download JSON** for the full record
  (job + result).
- **CSV export** on the Jobs Explorer and Dead Letter Queue pages (current page,
  respecting the active filters).
- **Cross-queue DLQ recovery.** The DLQ page can retry or purge across *every*
  affected queue in one action (incident recovery), tolerating per-queue failures.
- **Pause all / Resume all queues** from the Queues page header — the first reflex
  during an incident or deploy.
- **Cron advanced options + next-run preview.** The Cron create form now exposes
  timezone, priority, prevent-overlap and skip-if-no-worker, and shows a live
  preview of the next fire times (with client-side expression validation) so a
  mistyped schedule is caught before it's created.

## [0.0.18] - 2026-07-03

### Fixed
- **Docs:** clarified the agent's Host-allowlist note — `BIND_ADDR` disables the
  DNS-rebinding Host check only on the **standalone binary** (`scripts/serve.ts`);
  the plain `bun run agent` always binds `127.0.0.1` with the gate on, so
  `AGENT_ALLOWED_HOSTS` is its only lever.

## [0.0.17] - 2026-07-03

### Security
- **`AGENT_TOKEN` is now wired end-to-end (was a functional dead-end).** The
  browser agent client (`bq.ts` `agent()`) never sent a token, so a control
  agent started with `AGENT_TOKEN` set rejected every start/stop/restart/config
  call with 401 — and `bq.ts`'s 401 handler popped the **server** token prompt,
  which can never satisfy an **agent** 401 (an unfixable loop). Now the agent
  client sends the agent token, the `auth:required` event is **scoped**
  (`server` vs `agent`) so the lock screen asks for the right one, and there's
  an **Agent token** field in Settings (memory-only for the browser session).
- **DNS-rebinding read exposure closed on the control agent.** The Origin
  allowlist doesn't cover a *same-origin* request, so a page whose DNS was
  rebound to `127.0.0.1` could read `/control/status`, `/control/logs` and the
  `/db/*` inspector (job payloads) over Origin-less GETs — even with
  `AGENT_TOKEN` set (the token exempts reads). The agent now enforces a
  **Host-header allowlist** (loopback + `AGENT_ALLOWED_HOSTS`); an attacker
  domain rebound to loopback fails it. The standalone binary applies the same
  gate across `/api`, `/agent` and assets when bound to loopback (a non-loopback
  `BIND_ADDR` is unchanged — that's an explicit LAN opt-in).
- **Alert channel secrets no longer persisted in plaintext.** `alertsStore` had
  no `partialize`, so `webhook`/`slack` channel targets (secret URLs) were
  written to `localStorage`. They're now kept in memory only (email targets,
  not credentials, still persist), matching the connection-token / S3-key policy.

### Fixed
- **Benchmark "Clean queue" no longer reports a false success.** With the server
  unreachable, the verification `counts()` failed silently and the UI showed a
  green "Cleaned — 0 jobs remain" having cleaned nothing. It now surfaces
  "Clean unverified — <error>" when the verifying read fails.
- **Copilot error messages: a rate-limit/overload error that mentions the model
  id is no longer mislabeled as "invalid model id".** `friendly()` classified
  any message containing "model" as a bad model; rate-limit/overload is now
  matched first and the model-error branch only fires on genuine not-found/
  invalid-model signals.
- **Blue `StatCard` values now meet contrast on the light theme** (`light:` shade
  override, matching `StatusBadge`).
- **Demo mode now renders Server Control.** The GitHub Pages demo faked no
  `/control/*` endpoint, so ServerControl got a bare `{ ok: true }`; it now
  returns a coherent running-server snapshot (status / logs / config).

### Changed
- **`agent/` and `scripts/` are now typechecked** by the build gate
  (`tsconfig.agent.json`, `bun-types`) — the shipped npm bin (`serve.ts`) and
  the security-sensitive agent code previously passed the gate with no
  typecheck. This surfaced and fixed four latent type errors (Bun subprocess
  stream casts, a readonly-tuple spawn arg, a `URL`→`Request` construction). The
  Biome exclusion of those dirs is unchanged (lint/format style, not types).

## [0.0.16] - 2026-07-03

### Fixed
- **Server Control now works with a custom `AGENT_PORT` (npm package /
  standalone binaries) — and from a remote browser.** The SPA's agent URL was
  baked at build time (`VITE_BUNQUEUE_AGENT_URL`, default `localhost:6800`),
  so overriding `AGENT_PORT` left the Server page on "Control agent
  unreachable", and a remote browser could never reach the loopback-only
  agent at all. The all-in-one server now bridges the agent **same-origin at
  `/agent/*`** (in-process, no loopback hop) and injects
  `window.__BUNQUEUE_AGENT_URL__ = '/agent'` into the served index.html;
  `lib/bq.ts` reads the runtime value before the baked-in one. The agent's
  Origin allowlist and optional `AGENT_TOKEN` still apply unchanged — this
  changes reachability, not authorization: for remote (non-localhost) access
  you must still opt the browser-facing origin in via
  `AGENT_ALLOWED_ORIGINS=http://myhost:8080`. Dev (`bun start`) is untouched.

## [0.0.15] - 2026-07-03

### Changed
- **Zero-dependency npm package.** `agent/logger.ts` is now a dependency-free
  console logger with the same pino call signature and NDJSON output shape
  (numeric `level`, `time`, merged fields, an `Error` first-arg lifted to
  `err.message`/`err.stack`) plus colorized pretty lines on a TTY — pino and
  pino-pretty were the package's only runtime dependencies, so
  `bunx bunqueue-dashboard` now installs the dashboard tarball and nothing
  else (29 packages / ~5.2 MB → 1 package / ~1.8 MB on disk).
- **Slimmer assets: latin + latin-ext font subsets only.** The fontsource
  index imports pulled cyrillic/greek/vietnamese woff2 the UI never renders;
  a hand-picked `src/fonts.css` keeps the same font-family names and
  unicode-ranges with 4 files instead of 12. Together with dropping
  CHANGELOG.md from the tarball, the npm package goes 667 kB → 543 kB
  (1.7 MB → 1.6 MB unpacked). Non-latin text falls back to the system font.
- **Docs now cover the npm package.** Quickstart, docs home, Deployment, and
  PM2 all lead with `bunx bunqueue-dashboard` (env knobs, global install,
  PM2 interpreter line); the PM2 release-download example no longer hardcodes
  a stale tag.

## [0.0.14] - 2026-07-03

### Added
- **npm package: `bunx bunqueue-dashboard`.** The dashboard is now publishable
  to npm as a Bun-first CLI: one command serves the prebuilt SPA, proxies
  `/api/*` to the bunqueue server, and runs the control agent — the same
  `scripts/serve.ts` the standalone binaries compile, running uncompiled
  (verified: SPA, history fallback, proxy, and agent all answer from a tarball
  install). The tarball ships `dist/` + the agent + the embed manifest only;
  runtime dependencies are down to `pino`/`pino-pretty` (the UI libraries are
  build-time and moved to devDependencies). `release.yml` gains an idempotent
  `npm` job: it publishes with `--provenance` iff the `NPM_TOKEN` secret is set
  and the version isn't already on the registry — a missing secret or an
  un-bumped version is a clean skip, never a failure.

## [0.0.13] - 2026-07-03

### Fixed
- **A page opened in a background tab no longer sits on "Loading…" forever.**
  `usePolledData` paused polling while the tab was hidden — including the very
  first fetch, so a cmd-clicked tab showed a permanent spinner (and the sidebar
  a permanent "connecting") until focused. The first fetch now always runs;
  only the recurring refreshes pause with the Page Visibility API.
- **Overview / Metrics / Usage / Jobs no longer report 0 completed jobs after a
  server restart.** Their Completed / Failed cards and error rates read the
  `totalCompleted`/`totalFailed` session counters (zeroed on every restart,
  labeled "all time") while the queues visibly held thousands of completed
  jobs. They now read the recorded counts (`stats.completed` + per-queue failed
  sums from `/queues/summary`); the counters that really are per-session
  (pushed/pulled) are now labeled "since restart", and Diagnostics' "Lifetime
  totals" card is renamed "Totals since restart".
- **"100.00% success rate" is no longer claimed over zero processed jobs.**
  Error/success rates render an em dash until at least one job has completed
  or failed (`errorRate` now returns `null` for an empty denominator).
- **Jobs Explorer stat cards no longer flash hard zeros while loading** — they
  show placeholders until the overview poll arrives, and the Total card is
  labeled "all queues" so the global numbers aren't read as the selected
  queue's.
- **Process logs (Server page) no longer show raw ANSI escape codes** — the
  bunqueue banner's `[1m…[0m` color noise is stripped from display, search,
  copy, and download (new `stripAnsi` in `lib/format.ts`).
- **Environment-variable rows (Server page) get a usable value field.** The
  KEY input swallowed the whole row and the value input collapsed to a sliver:
  `Input` always carries `w-full` and `cn()` does no Tailwind conflict
  resolution, so the `w-2/5`/`flex-1` passed by the editor lost to it. Widths
  now live on wrapper divs.

### Changed
- **Dead Letter Queue auto-selects the biggest non-empty queue** on first load
  (like DLQ Control) instead of parking on a "Select a queue" prompt.
- **Flows remembers the flows you've viewed** (locally, up to 8) and offers
  them as one-click chips in the empty state — bunqueue has no "list flows"
  endpoint, so this replaces a dead end with a way back in.

## [0.0.12] - 2026-07-03

### Added
- **Animated product tour.** A roughly 50-second guided tour on the README (an
  optimized GIF) and on the docs home (an autoplaying, muted, looping MP4, a far
  lighter video so it does not slow the home page), clicking through the
  overview, queues, jobs, the dead-letter queue, flows, the SQLite inspector,
  and the AI Copilot.

## [0.0.11] - 2026-07-03

### Added
- **Copilot (experimental): an in-dashboard AI assistant.** A chat panel (the
  button in the bottom right) that reads your live queue state and can propose
  actions you confirm before they run. Bring your own model via the Vercel AI
  SDK: Claude (Anthropic), ChatGPT (OpenAI), Gemini (Google), GLM (Z.ai),
  OpenRouter (one key for every model), or any OpenAI-compatible endpoint
  (Groq, Together, a local Ollama or LM Studio). Your API key stays in memory
  for the session only and is never written to disk; the provider and model are
  remembered. Read tools (queues, jobs, DLQ, workers, crons, health) run
  immediately; mutating tools (retry, promote, remove, pause/resume, retry/purge
  DLQ) are gated behind an explicit in-chat confirmation. The whole panel plus
  the AI SDK (~165 KB gz) is lazy-loaded, so it adds nothing to the initial
  bundle. New `docs/guide/copilot` page.

### Changed
- **Bundle budget now measures the INITIAL load, not every chunk.** The
  `bun run size` gate reads Vite's build manifest and sums the entry chunk plus
  its static imports (currently ~91 KB gz, budget 230 KB), so lazily-loaded
  features (the demo shim, the Copilot) no longer count against it. A separate,
  generous cap on the grand total still guards against a runaway dependency.

## [0.0.10] - 2026-07-03

### Added
- **Flows: an interactive job-flow DAG.** A new page that draws a job flow as a
  graph, parent to children (solid edges) and dependency edges (dashed), with
  every node coloured by state. Paste any job ID (or use the new **View flow**
  link in the Job Inspector); the page climbs `parentId` to the flow's root, then
  walks `childrenIds` and `dependsOn` client-side (bunqueue has no single
  "get whole flow" endpoint), lays it out with a pure, unit-tested layered-layout
  engine, and lets you click any node to inspect it. 100% frontend, no graph
  library. Demo mode ships a sample flow so the page is populated out of the box.
  New "Flows" nav item (Queues) and a `docs/guide/flows` page.

### Changed
- **Full-width pages.** Add Job and Settings now fill the content width with a
  two-column layout instead of a narrow centred column, and the Job Inspector
  lookup bar spans the width.

### Fixed
- **Classic DLQ page no longer crashes.** It rendered the job's `attempts` field
  directly, but the verified DLQ-entry shape makes `attempts` an array, so React
  threw "Objects are not valid as a React child" (a white screen) against both a
  real server and the demo. It now shows the attempt count, and the row key no
  longer relies on a missing `id`.
- **Job Inspector custom-ID lookup.** A `200` with no `job` (a custom id that
  resolves to nothing) is now treated as "not found" instead of throwing
  `Cannot read properties of undefined (reading 'state')`. Demo mode also answers
  `GET /jobs/custom/:id`, so custom-id lookups work there too.

## [0.0.9] - 2026-07-03

### Added
- **MCP Server page + docs.** A setup and reference for bunqueue's Model Context
  Protocol server (`bunqueue-mcp`), which lets AI agents (Claude Desktop, Claude
  Code) drive the queue. Copy-able configs for both connection modes (embedded
  via `DATA_PATH`, and TCP via `BUNQUEUE_MODE`/`HOST`/`PORT`/`TOKEN`), plus the
  full capability inventory: 73 tools across 12 categories, 5 resources, and 3
  prompts. New "MCP" item in the Management nav and a `docs/guide/mcp` page.
  Because `bunqueue-mcp` is a separate stdio process launched by the MCP client,
  the page is a guide, not a live monitor.

## [0.0.8] - 2026-07-03

### Added
- **SEO: JSON-LD structured data** (schema.org) on every docs page, a
  `SoftwareApplication` node on the home and a `TechArticle` + `BreadcrumbList`
  on each content page, all linked to a shared `WebSite` + `Person` graph, so the
  docs are eligible for rich results. Plus `og:locale`, `og:image:alt` /
  `twitter:image:alt`, and explicit `robots` directives (`index, follow,
  max-image-preview:large, max-snippet:-1`).
- **Enterprise, fluid docs typography.** The docs now use the same variable fonts
  as the app (Inter for text, JetBrains Mono for code), self-hosted with no CDN,
  and a fluid (viewport-scaled) type scale for headings and body copy, with
  optical sizing, Inter stylistic sets, and tabular figures in code and tables.

### Fixed
- **Demo mode: the Database page no longer crashes** (`Cannot read properties of
  undefined (reading 'toUpperCase')`). The SQLite inspector's `/db/*` endpoints
  now return proper demo fixtures (info, table list, per-table schema and rows,
  and a read-only query result), so the inspector is fully explorable in the demo
  instead of erroring.
- **Demo mode:** `GET /queues/:q/dlq/stats` now returns a stats-shaped body (it
  was mis-routed to the DLQ-entries fixture, leaving the demo DLQ stat cards
  empty), and the base/`/api` path stripping is anchored to a segment boundary so
  a path like `/apihealth` can't be mis-stripped.

## [0.0.7] - 2026-07-03

### Added
- **Demo mode.** A bundled fetch/SSE shim answers every bunqueue API call from a
  fixture captured from a real bunqueue 2.8.26 server, so the whole dashboard is
  explorable with no backend: queues, jobs, DLQ, cron, webhooks, and a live
  activity feed that actually animates. A "Live demo" badge marks it. The demo
  code and its fixture load lazily, so they add nothing to the normal bundle.
- **Live demo hosting.** The GitHub Pages app now ships in demo mode, so
  `https://egeominotti.github.io/bunqueue-dashboard/` is a fully clickable live
  demo. Linked from the README, the docs home, and the Quickstart.

### Changed
- The GitHub Pages build serves the root app in demo mode (`VITE_DEMO=1`) instead
  of an empty "point it at your server" shell. To drive a real server, build your
  own (Docker / the standalone binary) without `VITE_DEMO`.

## [0.0.6] - 2026-07-03

### Added
- **Token lock screen.** When the bunqueue server runs with `AUTH_TOKENS` and a
  request comes back `401`, a lock overlay prompts for the bearer token, stores
  it for the session (never persisted to disk, same as before), and dismisses. If
  the token is still rejected, the next poll re-locks. Includes an "Open Settings
  instead" escape. To wire it up, `bq.ts` now emits an `auth:required` event on a
  `401` (and still throws), so the UI can prompt for credentials.

## [0.0.5] - 2026-07-03

### Added
- **Quickstart.** A dedicated Quickstart page (prerequisites, install, one-command
  run, connecting a server, and next steps), linked from the docs nav and the
  "Getting started" sidebar group, plus a prominent "Quick start" hero action and
  section on the docs home.

## [0.0.4] - 2026-07-03

### Added
- **Lighthouse CI** on pull requests: performance, accessibility, best-practices,
  and SEO budgets for the built SPA, with the report uploaded to temporary public
  storage. Thresholds are advisory (`warn`) for now; promote to `error` to
  enforce.

### Fixed
- **Pages deploy timeout** set to the `deploy-pages` action's real maximum
  (600000 ms; the previous 900000 was clamped by GitHub with a warning).
  Documented that a "Deployment failed, try again later" is a transient
  Pages-backend error to re-run, not a config problem.

## [0.0.3] - 2026-07-03

### Added
- **Command palette (Cmd/Ctrl-K).** Fuzzy-search every page plus a few actions
  (toggle theme, open docs) and jump there, fully keyboard-driven (↑/↓, ↵, esc),
  with an accessible backdrop and a Topbar search trigger. Its command list is
  sourced from the sidebar nav, so new sections appear automatically.
- **Bundle-size budget** (`bun run size`), enforced in CI: fails the build if the
  total gzipped JavaScript exceeds 230 KB (currently ~162 KB), so a careless
  dependency can't silently bloat the app.

## [0.0.2] - 2026-07-03

### Added
- **Structured logging with pino + pino-pretty** for the control agent and the
  standalone server (replaces plain `console.log`): pretty and colorized on a
  terminal, newline-delimited JSON in production, level via `LOG_LEVEL`.
- **Accessibility:** a "Skip to content" link (bypasses the nav for keyboard and
  screen-reader users) and full `prefers-reduced-motion` support.
- **Community-health files:** `SECURITY.md`, `CONTRIBUTING.md`,
  `CODE_OF_CONDUCT.md`, and bug-report / feature-request issue templates.
- **CI hardening:** a dependency audit (`bun audit`) and test coverage on every
  run, plus a **CodeQL** SAST workflow.
- **Supply-chain integrity:** release binaries now ship a `SHA256SUMS` file and a
  signed **build-provenance attestation**; the Docker image gets an **SBOM** and
  a signed provenance attestation (verifiable with `gh attestation verify`).
- **Full truth-table test** for `jobActions.actionGates` (the job-action gating
  source of truth).
- **README hero screenshot** and a screenshot gallery.

### Changed
- **The standalone server binds `127.0.0.1` by default** (`BIND_ADDR=0.0.0.0` to
  expose): the `/api` proxy to bunqueue's admin API is no longer reachable from
  the whole network out of the box.
- **Dark-theme accent darkened to `#db2777`** so white text on accent buttons and
  badges meets WCAG AA contrast (was 3.5:1).

### Fixed
- Declared `VITE_BUNQUEUE_AGENT_URL` in the env type definitions (was read
  untyped).

## [0.0.1] - 2026-07-02

First tagged release. A web dashboard that fully drives a bunqueue server over
its public HTTP API plus a small local control agent, with an illustrated
documentation site.

### Added
- **Full control surface.** View and drive queues, jobs, the dead-letter queue,
  cron, webhooks, and workers. Every job action is gated by the job's real
  current state (`src/lib/jobActions.ts`) so the UI never offers something the
  server would reject.
- **Live, not just polled.** Cheap polling plus a Server-Sent-Events stream for
  real-time job activity, with automatic reconnect and rolling throughput,
  latency, and queue-depth charts.
- **Process lifecycle.** A small local control agent (loopback-bound,
  CORS-locked to an allowlist, optional `AGENT_TOKEN`) starts, stops, and
  restarts the bunqueue process with live logs.
- **Read-only SQLite inspector** (`/database`): browse tables, schema and
  indexes, page through rows, and run statement-allowlisted, row-capped,
  read-only queries with `EXPLAIN` and CSV/JSON export.
- **Two API clients by design:** the original `src/lib/api.ts` behind the
  first-generation classic pages, and the complete, shape-verified,
  strict-error-checked `src/lib/bq.ts` behind every Pro control page.
- **Illustrated documentation site** (VitePress, published to GitHub Pages under
  `/docs/`): a user-first, screenshot-backed page per dashboard section, a
  Mermaid data-flow diagram, local search, and auto-generated
  `llms.txt` / `llms-full.txt`.
- **Deployment guides:** Docker (Caddy), Kubernetes, PM2, and hosting-platform
  recipes (Vercel, Netlify, Cloudflare Pages, GitHub Pages, Render, Fly.io,
  Railway, Google Cloud Run), plus an overview of the two deployment modes.
- **SEO on the docs:** `sitemap.xml`, `robots.txt`, per-page canonical links and
  meta descriptions, and Open Graph / Twitter cards.
- **Docker image** served with Caddy (gzip + zstd, SPA history fallback,
  immutable asset caching), published to the GitHub Container Registry.
- **CI/CD:** the lint + build + test gate on every push and PR, GitHub Pages
  deploy, multi-arch Docker image, and a Release workflow that cross-compiles
  standalone executables for 5 platforms (the all-in-one SPA + `/api` proxy +
  control agent in one binary).
- **Custom brand:** a queue-badge logo and favicon, and hand-drawn monoline
  feature icons on the docs home.

[Unreleased]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.8.0...HEAD
[1.8.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.9...v1.7.0
[1.6.9]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.8...v1.6.9
[1.6.8]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.7...v1.6.8
[1.6.7]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.6...v1.6.7
[1.6.6]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.5...v1.6.6
[1.6.5]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.4...v1.6.5
[1.6.4]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.3...v1.6.4
[1.6.3]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.2...v1.6.3
[1.6.2]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.1...v1.6.2
[1.6.1]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.4.4...v1.5.0
[1.4.4]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.4.3...v1.4.4
[1.4.3]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.4.2...v1.4.3
[1.4.2]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.4.1...v1.4.2
[1.4.1]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.2.4...v1.3.0
[1.2.4]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.2.3...v1.2.4
[1.2.3]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.2.2...v1.2.3
[1.2.2]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.1.6...v1.2.0
[1.1.6]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.1.5...v1.1.6
[1.1.5]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.1.4...v1.1.5
[1.1.4]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.0.5...v1.1.0
[1.0.5]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.0.4...v1.0.5
[1.0.4]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.0.3...v1.0.4
[1.0.3]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/egeominotti/bunqueue-dashboard/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.47...v1.0.0
[0.0.47]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.46...v0.0.47
[0.0.46]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.45...v0.0.46
[0.0.45]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.44...v0.0.45
[0.0.44]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.43...v0.0.44
[0.0.43]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.42...v0.0.43
[0.0.42]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.41...v0.0.42
[0.0.41]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.40...v0.0.41
[0.0.40]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.39...v0.0.40
[0.0.39]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.38...v0.0.39
[0.0.38]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.37...v0.0.38
[0.0.37]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.36...v0.0.37
[0.0.36]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.35...v0.0.36
[0.0.35]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.34...v0.0.35
[0.0.34]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.33...v0.0.34
[0.0.33]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.32...v0.0.33
[0.0.32]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.31...v0.0.32
[0.0.31]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.30...v0.0.31
[0.0.30]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.29...v0.0.30
[0.0.29]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.28...v0.0.29
[0.0.28]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.27...v0.0.28
[0.0.27]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.26...v0.0.27
[0.0.26]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.25...v0.0.26
[0.0.25]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.24...v0.0.25
[0.0.24]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.23...v0.0.24
[0.0.23]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.22...v0.0.23
[0.0.22]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.21...v0.0.22
[0.0.21]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.20...v0.0.21
[0.0.20]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.19...v0.0.20
[0.0.19]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.18...v0.0.19
[0.0.18]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.17...v0.0.18
[0.0.17]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.16...v0.0.17
[0.0.16]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.15...v0.0.16
[0.0.15]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.14...v0.0.15
[0.0.14]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.13...v0.0.14
[0.0.13]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.12...v0.0.13
[0.0.12]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.11...v0.0.12
[0.0.11]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.10...v0.0.11
[0.0.10]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.9...v0.0.10
[0.0.9]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.8...v0.0.9
[0.0.8]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.7...v0.0.8
[0.0.7]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.6...v0.0.7
[0.0.6]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.5...v0.0.6
[0.0.5]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.4...v0.0.5
[0.0.4]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.3...v0.0.4
[0.0.3]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.2...v0.0.3
[0.0.2]: https://github.com/egeominotti/bunqueue-dashboard/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/egeominotti/bunqueue-dashboard/releases/tag/v0.0.1
