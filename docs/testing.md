---
title: Testing & verification
description: Reproduce the quality gate, coverage floors, cross-browser Playwright suites, managed runtime tests, PostgreSQL Fleet checks, and soak tests.
---

# Testing & verification

Reproduce the full verification gate on your machine, and look up what each suite proves.

A page that renders without errors proves navigation only. An operation counts as verified when a real Bunqueue server accepts the command and the resulting state is read back. Unit and contract tests cover races, malformed responses, and disabled controls. The public demo uses fixtures and proves nothing about live connectivity or persistence.

## Before you start

- **Bun**, at the version pinned in `.bun-version`.
- **Docker**, for the PostgreSQL Fleet and local MinIO S3 suites.
- Loopback ports `29380-29384`, `29390`, and `29556` free.

Runtime and broker versions are pinned in `.bun-version`, `package.json`, the Dockerfiles, and the CI workflows. `bun run version:check` enforces parity.

## Steps

1. Install dependencies from the lockfile.

   ```bash
   bun install --frozen-lockfile
   ```

2. Install the Playwright browsers.

   ```bash
   bun run test:e2e:browser:install
   ```

3. Run the six-stage quality pipeline.

   ```bash
   bun run quality
   ```

4. Run the cross-browser suite.

   ```bash
   bun run test:e2e:browser
   ```

5. Run the PostgreSQL Fleet and managed suites, one at a time.

   ```bash
   bun run test:e2e:browser:postgres-fleet
   bun run test:e2e:browser:managed
   ```

6. Run the documentation suite.

   ```bash
   bun run test:e2e:docs
   ```

## Check that it works

Every command exits with code `0`. On a failure, Playwright writes screenshots, videos, and traces to `test-results/`.

```bash
bunx playwright show-trace test-results/<path-to-trace.zip>
```

## Coverage floors

`bun run test:coverage` enforces three gates.

| Gate | Script | Rule |
| --- | --- | --- |
| Aggregate floor | `scripts/check-coverage.ts` | **88% lines** and **89% functions** across non-`.tsx` logic modules |
| Critical floors | `scripts/criticalCoveragePolicy.ts` | Higher per-module floors on lifecycle, auth, config persistence, and database execution modules |
| Module inventory | `scripts/check-test-inventory.ts` | Every application module is covered, or explicitly classified as type-only or an externally exercised entrypoint |

- All-scope totals, including imported `.tsx` files, are logged on every run, so component coverage gaps stay visible.
- `agent/manager.ts` has a line-counter carve-out. Its function coverage is still enforced.

::: details Critical per-module floors

| Module | Lines | Functions |
| --- | --- | --- |
| `agent/manager/process.ts` | 95% | 94% |
| `agent/manager/configStore.ts` | 90% | 90% |
| `agent/server/policy.ts` | 99% | 95% |
| `agent/server/lifecycle.ts` | 98% | 90% |
| `agent/server/managedRuntime.ts` | 95% | 95% |
| `agent/db/processWorker.ts` | 85% | 85% |
| `agent/db/queryTimeout.ts` | 85% | 85% |
| `agent/db/exportTimeout.ts` | 75% | 80% |

:::

## Browser suites and reserved ports

| Suite | Command | Ports |
| --- | --- | --- |
| Cross-browser matrix | `bun run test:e2e:browser` | `29380-29384` |
| Managed Chromium | `bun run test:e2e:browser:managed` | `29380-29384`, plus `29390` for MinIO |
| PostgreSQL Fleet | `bun run test:e2e:browser:postgres-fleet` | Free ports picked at run time |
| Documentation | `bun run test:e2e:docs` | `29556` |

| Suite | Scope |
| --- | --- |
| Cross-browser matrix | 63 tests: 21 scenarios on Chromium, Firefox, and WebKit, against an authenticated Bunqueue process served under `/e2e/dashboard`. |
| Cross-browser navigation | Visits all 35 sidebar destinations, all 11 Classic pages, `/cron-manager`, and the 404 page. |
| Cross-browser scenarios | WCAG A and AA checks, SSE restart recovery, jobs, DLQ, cron, webhook, and benchmark flows, and native discovery, history, and monitoring scenarios. |
| Managed Chromium | Launches the pinned Bunqueue CLI through the control agent. Uses a disposable local MinIO container (`pgsty/minio`) with synthetic local credentials only. |
| Managed scenarios | Managed Start, Stop, and Restart, Workflow Engine handlers, FlowProducer, Queue SDK metrics, SQLite inspection, MCP stdio discovery, and local S3 backup and restore. |
| PostgreSQL Fleet | Starts a disposable PostgreSQL container (`postgres:alpine`), three separately authenticated brokers, and three agents. |
| PostgreSQL Fleet scenarios | Fleet topology grouping, managed controls, cross-node state, and multi-profile Global Search and Failures. |
| Documentation | Builds VitePress and serves it on loopback in Chromium. Checks every generated clean URL at desktop (1440 px) and mobile (390 px). |
| Documentation checks | Hydration, browser errors, horizontal overflow, search, Back navigation, and both Mermaid diagrams (`/architecture`, `/guide/fleet`). |

- Run only one regular or managed browser suite at a time. They share ports `29380-29384`.
- Fixed test ports stay below every OS ephemeral range (Linux starts at 32768, macOS and Windows at 49152). An outbound client socket opened during seeding can never take one first.
- All test databases, config snapshots, and containers are disposable and cleaned up on exit.

### Focused iterations

Build once, then run a single spec.

```bash
bun run build && bun scripts/gen-embed.ts
bunx playwright test e2e/operations.e2e.ts --project=chromium
bunx playwright test e2e/monitoring.e2e.ts --project=chromium
```

## Resilience soak and reconnect checks

```bash
bun run build:bin
bun run test:binary
BQ_SOAK_SECONDS=1800 BQ_SOAK_ROWS=1000000 bun run test:soak
BQ_RECONNECT_CYCLES=100 bun run test:e2e:browser --project=chromium --grep=resilience
```

| Run | Load |
| --- | --- |
| Default `quality:runtime-d` gate | 100,000 rows for at least 30 s |
| Scheduled or manual resilience workflow | 1,000,000 rows for 30 minutes, plus 100 real upstream broker restarts in Chromium |

The resilience workflow asserts a 128 MiB ceiling on native memory-footprint growth (RSS where the footprint is unavailable), plus control latency, child cleanup, and browser heap limits.

## CI pipeline

| Topic | Behavior |
| --- | --- |
| Quality jobs | In `.github/workflows/validation.yml`, `quality` fans out in parallel across `quality:static`, `quality:unit`, and `quality:runtime-a` through `quality:runtime-d`. |
| Browser jobs | Chromium, Firefox, WebKit, PostgreSQL Fleet, managed-server, and docs suites run in separate jobs. |
| Branch protection | All jobs report into one status, `Stability gate` (`.github/main-ruleset.json`). |
| Pushes to `main` | Docker, Pages, and Release wait for the gate of that commit through `ci-gate.yml`. They do not validate again. |
| Release artifacts | Release publishes the exact `dist/` and native binaries that the CI run tested. |
| Run id | It comes from the passed gate check itself, so it resolves while the rest of the CI run is still finishing. |
| Version tags and manual runs | They validate inside their own workflow. |
| Cancellation | CI cancels superseded pull request runs, never a `main` run. Every `main` commit is deployed. |

### Native binary validation

Validation compiles and runs the standalone release binary on five native platforms, with no `bun` executable on `PATH`: Ubuntu x64 and arm64, macOS x64 and arm64, and Windows x64. GitHub Releases ship those exact tested binaries.

| Area | Checked |
| --- | --- |
| Packaging | Embedded assets and `BASE_PATH` |
| Access | Authentication and `/api` proxying |
| SQLite | Browsing, query, and export |
| Recovery | Timeout recovery, config persistence, and clean shutdown |

## Section coverage matrix

All 35 sidebar destinations, all 11 Classic routes, `/cron-manager`, and the 404 fallback are visited on Chromium, Firefox, and WebKit. This matrix lists the behavior verified beyond navigation.

| Section | Real verification | Suite or prerequisite |
| --- | --- | --- |
| Overview | Authenticated dashboard snapshot. SSE reconnection after a real broker restart. | `dashboard.e2e.ts` |
| Fleet | Three healthy APIs, shared PostgreSQL target and namespace grouping, cross-node state | PostgreSQL Fleet browser suite |
| Queues and Queue Detail | A submitted queue appears and its detail opens. Pause and resume are observed across brokers. | Operations and Fleet browser suites |
| Jobs and Job Inspector | UI-created payload readback, full and filtered multi-page CSV export, URL history, priority and delay edits, promotion, log add and clear, and disabled destructive controls | `jobs-inventory`, Operations, Managed, Fleet |
| Global Search | Cross-profile correlation-ID and job search, saved browser views, URL reload, read-only non-claiming queue scans, and source drill-in | `native-discovery.e2e.ts` and PostgreSQL Fleet |
| Failures | Grouped terminal failures and DLQ evidence across profiles, with source profile inspection | `native-discovery.e2e.ts` and PostgreSQL Fleet |
| Dead Letter Queue and DLQ Control | A deliberate unrecoverable job failure renders in both views. Retry and purge stay disabled. | `monitoring.e2e.ts` |
| Cron Jobs | A cancelled confirmation leaves state unchanged. Confirmed create and delete, with the schedule visible across Fleet nodes. | `dashboard.e2e.ts` and Fleet |
| Workflow (all 5 routes) | UI start, durable signal, resume and abandon saga compensation, archive inspection, runtime reload, orphan recovery, and terminal cleanup | Managed suite and `test:e2e:workflow` |
| Job Flows | All five `FlowProducer` create modes, 14 inspection methods, and a safe log mutation through the UI | Managed suite and `test:e2e:flow` |
| Metrics | A seeded queue appears in the per-queue counts, and live telemetry connects | `monitoring.e2e.ts` |
| Metric History | Retained completed and terminal-failure buckets across `1h`, `24h`, and `7d` on managed brokers. An explicit unavailable state on unmanaged brokers. | `native-history.e2e.ts` and `native-history.managed.ts` |
| Monitoring Setup | Prometheus scrape and alert rule exports with validation, plus native Webhook links | `native-monitoring.e2e.ts` and unit tests |
| Workers | Pagination and search across 301 registered workers. MCP worker registration, heartbeat, real ID readback, and UI cleanup of a naturally stale idle record. | `workers-inventory.e2e.ts` and Managed suite |
| Logs | A newly enqueued job arrives live over SSE. The filter hides and restores the row. | `monitoring.e2e.ts` |
| Alerts | A browser rule evaluates a real waiting job, fires a breach, and is deleted | `monitoring.e2e.ts`. Needs an open tab, and has no external email or Slack backend. |
| Server | Managed Start, Stop, and Restart, generation tracking, TLS reload guards, and process log capture | Managed, Fleet, and `test/manager.test.ts` |
| Add Job and Bulk Add | Single enqueue, two-job JSON import, exact waiting count, group admission rejection, and full repeat, backoff, and dedup validation | Operations, Fleet, and unit suites |
| Queue Control | Stall and DLQ policy saves, delayed promotion, Queue SDK limits, groups, and metrics readback, and journal trimming | Managed, Fleet, and `test:e2e:queue-operations` |
| Webhooks | Create, disable, and delete a real registry entry, with independent API readback | Reserved `.invalid` URL. Outbound HTTP delivery is not tested. |
| Diagnostics | Version, Ping RTT, manual GC, heap statistics, and independent health and readiness probes | Operations and Managed suites |
| Benchmark | 40 jobs produced and completed by two simulated workers per engine. The server confirms 40 completed and zero waiting, active, or failed. | Operations suite, all 3 browsers |
| Database | Real SQLite schema, filtered grid, CSV export, read-only SQL result, and a rejected write with unchanged data | Managed suite, SQLite only |
| MCP | A real stdio client discovers 79 tools, 5 resources, and 3 prompts, reads the stats resource and the health prompt, and verifies worker registration against Bunqueue | Managed suite (`bunqueue-mcp` and `@modelcontextprotocol/sdk`). Not all 79 tools are invoked. |
| Usage | Runtime counters and a healthy storage response render accurately | `monitoring.e2e.ts` |
| S3 Backup | UI configuration, live upload and object list against local MinIO, stopped-server restore, and a readback that proves post-backup data rolled back | Managed suite. Cloud IAM and networking are not exercised. |
| Settings | Theme and poll interval survive a reload. Three profiles are saved and connection-tested. | Managed and Fleet. Tokens stay session-only. |
| Classic pages | All 11 Classic routes render cleanly, including the Classic queue detail | Navigation coverage on all 3 engines |

## Limits

- **Tokens after a reload.** An auth prompt after a full reload is expected, because credentials stay in memory only. Enter the token again.
- **Not covered here.** Outbound webhook delivery, cloud S3 IAM permissions, and live LLM providers need a dedicated environment.
- **Disabled mutations are not failures.** Check [Known Issues](/known-issues) before you treat an intentionally disabled action as a bug.

## Related

- [Development](/development): the local workflow and the gates in order.
- [Known Issues](/known-issues): the actions that stay disabled, and why.
- [Control Agent](/agent): the routes the runtime suites exercise.
