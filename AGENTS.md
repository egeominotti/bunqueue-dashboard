# AGENTS.md

Canonical instructions for AI coding agents working on **bunqueue-dashboard**. Subdirectory guides (`src/AGENTS.md`, `agent/AGENTS.md`, `docs/AGENTS.md`) provide local rules when editing those folders.

## Project overview

Web UI and local control plane for **Bunqueue**. Standard views talk to Bunqueue's public HTTP API (`:6790`) via polling and fetch-based SSE. Process lifecycle (`start`, `stop`, `restart`, `SIGHUP` TLS reload), Flow/Workflow/Queue SDK bridges, S3 backups, and read-only SQLite inspection run through a loopback-locked Bun control agent (`agent/`, `:6800`).

## Repository map

| Path | Role |
| --- | --- |
| `src/App.tsx` | Route table (all lazy routes come from `src/lib/routePrefetch.ts`) |
| `src/pages/control/*` | Pro pages (use `src/lib/bq/*` client; own the sidebar) |
| `src/pages/*` | Retained first-gen classic pages (`*-classic` routes; use `src/lib/api.ts`) |
| `src/features/<cap>/` | Hexagonal slices (`domain/`, `application/`, `infrastructure/`, `ui/`) |
| `src/components/layout/` | Shell (`AppLayout`, `Sidebar`, `Topbar`, `pageTitle.ts`, `ConnectionBadge`) |
| `src/components/ui/` | Dependency-free Tailwind + inline SVG UI primitives |
| `src/components/dashboard/stores/` | Zustand stores (tokens and secrets stay in memory only) |
| `src/lib/` | `bq/`, `api.ts`, `jobActions.ts`, `routePrefetch.ts`, polling/SSE hooks |
| `shared/` | Shared pure policy modules imported by both `src/` and `agent/` |
| `agent/` | Loopback control agent (`manager/`, `server/`, `db/`, `flow/`, `workflow/`, `queue/`, `backup/`) |
| `scripts/` | Dev launcher, all-in-one server (`serve.ts`), CI/harness/coverage/runtime validators |
| `test/` | Bun unit and DOM tests (`bun test`) |
| `e2e/` | Playwright suites (chromium/firefox/webkit, managed, docs) |
| `docs/` | VitePress documentation site and `llms.txt` |
| `deploy/helm/bunqueue-dashboard/` | Helm chart for the Docker image (version kept equal to `package.json`) |

## Fast inner loop (run after every change)

Always use native **`bun fmt`**, **`bun lint`** and **`bun check`**:

```bash
bun run agent:check      # bun fmt + 300-line cap + typecheck + bun lint + harness (~1s)
bun test <file>          # targeted unit tests
```

## Full verification gate (run before opening a PR)

```bash
bun run quality:static   # version pin, architecture, check, harness, build, size, docs, audit
bun run quality:unit     # full unit tests + coverage floors + critical floors + test inventory
bun run test:e2e:docs    # Playwright check across all docs routes (desktop + mobile + Mermaid)
```

Runtime and browser suites (`bun run test:e2e`, `bun run test:e2e:browser`, `bun run test:e2e:browser:managed`, `bun run test:e2e:browser:postgres-fleet`) run in CI under `.github/workflows/validation.yml` and can be invoked locally when touching transport, agent, or browser flows.

## Non-negotiable invariants

1. **Additive architecture:** build new pages under `src/pages/control/` or `src/features/` using `bq`, not `api.ts`. Do not break retained `*-classic` pages.
2. **300-line cap:** every `.ts` and `.tsx` file must stay at or below 300 lines after `bun fmt` (`bun run architecture`).
3. **Zero lint warnings:** `bun lint` (including type-aware rules and React Compiler diagnostics) must report 0 warnings and 0 errors. Never silence a rule to dodge a real fix.
4. **Fail-closed safety:** never enable job/queue mutations that lack upstream atomic preconditions (DLQ retry/remove/purge, completed-job requeue, Cancel, Discard, Drain, Clean except session-owned Benchmark, Obliterate). Central policy lives in `shared/flowOperationPolicy.ts` / `src/lib/jobActions.ts`.
5. **Memory-only secrets:** never persist server tokens, agent tokens, S3 keys, or alert channel URLs to `localStorage`, and never embed secrets in `VITE_*` build variables.
6. **Loopback and remote auth:** direct agent binds `127.0.0.1` with locked CORS, Origin allowlist, and Host allowlist. Remote or proxied access requires both `AGENT_TOKEN` (`/agent/*`) and `BUNQUEUE_TOKEN` (`/api/*`).
7. **Every runtime file needs a test strategy:** `scripts/check-test-inventory.ts` fails if a new runtime module in `src/` or `agent/` is uncovered by unit tests.
8. **Evergreen copy and clean prose:** do not hardcode Bun, Bunqueue, or dashboard patch versions in UI copy, `README.md`, or published docs. Do not use em dashes, en dashes, or marketing fluff in docs.
9. **Keep `bun.lock` committed:** CI installs with `bun install --frozen-lockfile`.
10. **Release rule (pushes to `main`):** bump `package.json` `version` and move changes into a dated `CHANGELOG.md` section with bottom comparison links.

## Deep reference docs (read on demand)

- System layout and data flow: `docs/architecture.md`
- Verified HTTP and agent contracts: `docs/api-mapping.md`
- Control agent endpoints and threat model: `docs/agent.md`
- Route table and sidebar mapping: `docs/pages.md`
- UI kit, stores, and shared hooks: `docs/components.md`
- Honest active limits and safety gates: `docs/known-issues.md`
- Test suites and verification matrix: `docs/testing.md`
