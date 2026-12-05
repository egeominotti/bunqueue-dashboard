---
title: Testing & verification
description: "How to reproduce the quality gate, coverage floors, cross-browser Playwright suites, managed runtime tests, PostgreSQL Fleet checks, and soak tests."
---

# Testing & verification

Rendering a page without errors only verifies navigation. An operation is verified when a real Bunqueue server accepts the command and the resulting state is observed back. The dashboard combines unit and contract tests (for races, malformed responses, and disabled controls) with real-server runtime and browser suites. The public demo uses fixtures and does not test live connectivity or persistence.

::: info Verification baseline
Pinned runtime and broker versions live in `.bun-version`, `package.json`, Dockerfiles, and CI workflows (`bun run version:check` enforces parity).
:::

## Reproduce locally

Requires **Bun** (version pinned in `.bun-version`), Docker (for PostgreSQL Fleet and local MinIO S3 suites), and Playwright browser binaries:

```bash
bun install --frozen-lockfile
bun run test:e2e:browser:install
bun run quality
bun run test:e2e:browser
bun run test:e2e:browser:postgres-fleet
bun run test:e2e:browser:managed
bun run test:e2e:docs
```

In `.github/workflows/validation.yml`, `quality` fans out in parallel across `quality:static`, `quality:unit`, and `quality:runtime-a` through `quality:runtime-d`, while Playwright runs Chromium, Firefox, WebKit, PostgreSQL Fleet, managed-server, and docs suites in separate jobs. All jobs report into one branch-protection status, `Stability gate` (`.github/main-ruleset.json`). On pushes to `main`, Docker, Pages, and Release wait for that commit's gate via `ci-gate.yml` instead of validating again, and Release publishes the exact `dist/` and native binaries that CI run tested (the run id comes from the passed gate check itself, so it resolves even while the rest of the CI run is still finishing). Version tags and manual runs still validate inside their own workflow. CI cancels superseded pull request runs but never a `main` run, because every `main` commit is deployed.

Validation also compiles and executes the standalone release binary on all five native platforms (Ubuntu x64/arm64, macOS x64/arm64, Windows x64) with no `bun` executable on `PATH`, checking embedded assets, `BASE_PATH`, authentication, `/api` proxying, SQLite browsing/query/export, timeout recovery, config persistence, and clean shutdown. GitHub Releases ship those exact tested binaries.

## Coverage floors

`bun run test:coverage` enforces three gates:

1. `scripts/check-coverage.ts` enforces aggregate floors of **88% lines** and **89% functions** across non-`.tsx` logic modules (all-scope totals including imported `.tsx` files remain logged so component coverage gaps stay visible; `agent/manager.ts` has a line-counter carve-out while keeping function coverage enforced).
2. `scripts/criticalCoveragePolicy.ts` enforces higher per-module floors on lifecycle, auth, config persistence, and database execution modules.
3. `scripts/check-test-inventory.ts` verifies every application module is either covered or explicitly classified as type-only or an externally exercised entrypoint.

## Browser suites & reserved ports

| Suite | Command | Scope & ports |
| --- | --- | --- |
| Cross-browser matrix | `bun run test:e2e:browser` | 63 tests (21 scenarios x 3 engines: Chromium, Firefox, WebKit) against an authenticated Bunqueue process served under `/e2e/dashboard`. Reserves loopback ports `29380-29384`. Visits all 34 sidebar destinations, all 11 classic pages, `/cron-manager`, and the 404 page; runs WCAG A/AA checks, SSE restart recovery, jobs/DLQ/cron/webhook/benchmark flows, and native discovery/history/monitoring scenarios. |
| Managed Chromium | `bun run test:e2e:browser:managed` | Chromium scenarios using ports `29380-29384` plus `29390` for a disposable local MinIO container (`pgsty/minio`, synthetic local credentials only). Launches the pinned Bunqueue CLI through the control agent and verifies managed Start/Stop/Restart, Workflow Engine handlers, FlowProducer, Queue SDK metrics, SQLite inspection, MCP stdio discovery, and local S3 backup/restore. |
| PostgreSQL Fleet | `bun run test:e2e:browser:postgres-fleet` | Starts a disposable PostgreSQL container (`postgres:alpine`), three separately authenticated brokers, and three agents. Verifies Fleet topology grouping, managed controls, cross-node state, and multi-profile Global Search and Failures. |
| Documentation | `bun run test:e2e:docs` | Builds VitePress and serves it on loopback port `29556` in Chromium. Checks every generated clean URL at desktop (1440 px) and mobile (390 px) for hydration, browser errors, horizontal overflow, search, Back navigation, and both Mermaid diagrams (`/architecture`, `/guide/fleet`). |

Keep ports `29380-29384` and `29390` free and run only one regular or managed browser suite at a time. Fixed test ports stay below every OS ephemeral range (Linux starts at 32768, macOS and Windows at 49152), so outbound client sockets opened during seeding can never take them first. All test databases, config snapshots, and containers are disposable and cleaned up on exit.

For focused browser iterations after `bun run build && bun scripts/gen-embed.ts`:

```bash
bunx playwright test e2e/operations.e2e.ts --project=chromium
bunx playwright test e2e/monitoring.e2e.ts --project=chromium
```

## Resilience soak & reconnect checks

```bash
bun run build:bin
bun run test:binary
BQ_SOAK_SECONDS=1800 BQ_SOAK_ROWS=1000000 bun run test:soak
BQ_RECONNECT_CYCLES=100 bun run test:e2e:browser --project=chromium --grep=resilience
```

The default `quality:runtime-d` gate uses 100,000 rows for at least 30 s. The scheduled/manual resilience workflow runs 1,000,000 rows for 30 minutes plus 100 actual upstream broker restarts in Chromium, asserting a 128 MiB native memory-footprint growth ceiling (falling back to RSS where unavailable), control latency, child cleanup, and browser heap limits.

## Section coverage matrix

All **34 sidebar destinations**, all 11 classic routes, `/cron-manager`, and the 404 fallback are visited on Chromium, Firefox, and WebKit. This matrix summarizes the behavioral verification beyond navigation:

| Section | Real verification | Suite / prerequisite |
| --- | --- | --- |
| Overview | Authenticated dashboard snapshot; SSE reconnection after an actual broker restart | `dashboard.e2e.ts` |
| Fleet | Three healthy APIs, shared PostgreSQL target + namespace grouping, cross-node state | PostgreSQL Fleet browser suite |
| Queues & Queue Detail | Submitted queue appears; detail opens; pause/resume observed across brokers | Operations + Fleet browser suites |
| Jobs & Job Inspector | UI-created payload readback; full and filtered multi-page CSV export; URL history; priority/delay edits, promotion, log add/clear, and disabled destructive controls | `jobs-inventory`, Operations, Managed, Fleet |
| Global Search | Cross-profile correlation-ID and job search, saved browser views, URL reload, read-only non-claiming queue scans, and source drill-in | `native-discovery.e2e.ts` + PostgreSQL Fleet |
| Failures | Grouped terminal failures and DLQ evidence across profiles with source profile inspection | `native-discovery.e2e.ts` + PostgreSQL Fleet |
| Dead Letter Queue & DLQ Control | Deliberate unrecoverable job failure renders in both views; retry and purge remain disabled | `monitoring.e2e.ts` |
| Cron Jobs | Cancelled confirmation leaves state unchanged; confirmed create/delete; schedule visible across Fleet nodes | `dashboard.e2e.ts` + Fleet |
| Workflow (all 5 routes) | UI start, durable signal, resume/abandon saga compensation, archive inspection, runtime reload, orphan recovery, and terminal cleanup | Managed suite + `test:e2e:workflow` |
| Job Flows | All five `FlowProducer` create modes, 14 inspection methods, and safe log mutation via UI | Managed suite + `test:e2e:flow` |
| Metrics | Seeded queue appears in per-queue counts and live telemetry connects | `monitoring.e2e.ts` |
| Metric History | Retained completed and terminal-failure buckets across `1h`, `24h`, and `7d` windows on managed brokers; explicit unavailable state on unmanaged brokers | `native-history.e2e.ts` + `native-history.managed.ts` |
| Monitoring Setup | Prometheus scrape/alert rule exports and validation plus native Webhook links | `native-monitoring.e2e.ts` + unit tests |
| Workers | Pagination and search across 301 registered workers; MCP worker registration, heartbeat, real ID readback, and UI cleanup of a naturally stale idle record | `workers-inventory.e2e.ts` + Managed suite |
| Logs | Newly enqueued job arrives live over SSE; filter hides and restores the row | `monitoring.e2e.ts` |
| Alerts | Browser rule evaluates a real waiting job, fires a breach, and is deleted | `monitoring.e2e.ts` (open tab required; no external email/Slack backend) |
| Server | Managed Start/Stop/Restart, generation tracking, TLS reload guards, and process log capture | Managed + Fleet + `test/manager.test.ts` |
| Add Job & Bulk Add | Single enqueue, two-job JSON import, exact waiting count, group admission rejection, full repeat/backoff/dedup validation | Operations + Fleet + unit suites |
| Queue Control | Stall/DLQ policy saves, delayed promotion, Queue SDK limits/groups/metrics readback, and journal trimming | Managed + Fleet + `test:e2e:queue-operations` |
| Webhooks | Create, disable, and delete a real registry entry with independent API readback | Reserved `.invalid` URL; outbound HTTP delivery not tested |
| Diagnostics | Version, Ping RTT, manual GC, heap statistics, and independent health/readiness probes | Operations + Managed suites |
| Benchmark | 40 jobs produced and completed by two simulated workers per engine; server confirms 40 completed and zero waiting/active/failed | Operations suite (all 3 browsers) |
| Database | Real SQLite schema, filtered grid, CSV export, read-only SQL result, and rejected write with unchanged data | Managed suite (SQLite only) |
| MCP | Real stdio client discovers 79 tools, 5 resources, and 3 prompts; reads stats resource and health prompt; verifies worker registration against Bunqueue | Managed suite (`bunqueue-mcp` + `@modelcontextprotocol/sdk`; not all 79 tools invoked) |
| Usage | Runtime counters and healthy storage response render accurately | `monitoring.e2e.ts` |
| S3 Backup | UI configuration, live upload and object list against local MinIO, stopped-server restore, and readback proving post-backup data rolled back | Managed suite (cloud IAM/networking not exercised) |
| Settings | Theme and poll interval survive reload; three profiles saved and connection-tested | Managed + Fleet (tokens stay session-only) |
| Classic pages | All 11 classic routes render cleanly, including classic queue detail | Navigation coverage across all 3 engines |

## Evidence & troubleshooting

Playwright writes failure screenshots, videos, and traces to `test-results/`:

```bash
bunx playwright show-trace test-results/<path-to-trace.zip>
```

If an auth prompt appears after a full reload, re-enter the token (credentials remain in memory only). Verify outbound webhook delivery, cloud S3 IAM permissions, and live LLM providers in a dedicated environment. Check [Known issues](known-issues.md) before treating intentionally disabled mutations as failures.
