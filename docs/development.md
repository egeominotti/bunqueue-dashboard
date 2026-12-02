---
title: Development
description: "Local development workflow for the bunqueue dashboard: pinned Bun version, dev launcher, bun run quality stages, linting/formatting rules, and the additive page checklist."
---

# Development

This repository pins **Bun** (version pinned in `.bun-version`) across `.bun-version`, `package.json`, `bun-types`, Docker base images, and CI workflows. `bun run version:check` fails on any Bun version or Playwright container image drift.

If you are setting up the dashboard for the first time, start with [Quickstart](quickstart.md) and [Deployment](deploy/index.md). Control-agent environment variables live in [Control agent configuration](agent.md#configuration).

## Running locally

```bash
bun install
bun start
```

`bun start` (`scripts/dev.ts`) launches Vite and the control agent directly with no intermediate `bun run` wrappers, so `SIGTERM` forwards cleanly and shutdown drains up to 35 s. To run them separately:

```bash
bun run agent   # 127.0.0.1:6800
bun dev         # http://localhost:5273 (strictPort: true)
```

Configure target brokers in Settings (or via `VITE_BUNQUEUE_URL`). In dev mode, Vite proxies `/api/*` to `http://localhost:6790`.

## The `bun run quality` pipeline

`bun run quality` runs the six blocking stages executed by CI (`.github/workflows/ci.yml`), Release, Docker, and Pages:

| Stage | Scripts | Scope |
| --- | --- | --- |
| `quality:static` | `version:check`, `architecture`, `check`, `build`, `size`, `docs:build`, `audit:high` | Pinned Bun and Playwright versions; 300-line TS/TSX cap; native typecheck + Oxlint + `bun fmt --check`; production Vite build; JS bundle budgets; VitePress build and dead-link check; blocking HIGH/CRITICAL dependency audit (zero ID exceptions; transitive fixes pinned in `overrides`). |
| `quality:unit` | `test:coverage` | `bun test` with aggregate logic floors (88% lines / 89% functions), per-module critical floors (`scripts/criticalCoveragePolicy.ts`), and module inventory enforcement (`scripts/check-test-inventory.ts`). |
| `quality:runtime-a` | `test:e2e:tls`, `test:e2e:upgrade`, `test:e2e:flow`, `test:e2e:workflow` | Real Bunqueue TLS bridges, SQLite upgrade migration, FlowProducer/Flow Job contracts, and Workflow Engine runtime controls. |
| `quality:runtime-b` | `test:e2e:queue-operations`, `test:e2e:postgres-fleet` | Queue SDK bridge plus three authenticated brokers and agents sharing PostgreSQL (Docker required). |
| `quality:runtime-c` | `test:package`, `test:runtime` | Packs the npm tarball, installs it in a clean consumer outside the repo, and tests both the packaged bin and the source standalone server. |
| `quality:runtime-d` | `test:soak` | Short database and control-agent resilience run (100,000 rows, at least 30 s). |

Playwright browser suites run separately:

```bash
bun run test:e2e:browser:install
bun run test:e2e:browser
bun run test:e2e:browser:managed
bun run test:e2e:browser:postgres-fleet
bun run test:e2e:docs
```

See [Testing & verification](testing.md) for ports, coverage policy, and soak commands.

## Typechecking, linting, formatting & file size

`bun run typecheck` runs native `bun check --no-script` across four configs: `tsconfig.json` (`src/`), `tsconfig.agent.json` (`agent/` and `scripts/`, excluding generated `scripts/embedded.gen.ts`), `tsconfig.examples.json`, and `tsconfig.e2e.json`.

`bun run lint` runs Oxlint (`.oxlintrc.json`) with `typeAware: true` (`oxlint-tsgolint`), plugins (`eslint`, `typescript`, `unicorn`, `oxc`, `react`, `jsx-a11y`), `reportUnusedDisableDirectives: "error"`, and the local JS rule `dashboard-policy/no-implicit-any-let`. Keep lint output at 0 errors and 0 warnings. Rules of Hooks, immutability, and unused disable directives fail the build, while React Compiler adoption rules (`refs`, `set-state-in-effect`, `purity`, `preserve-manual-memoization`) emit warnings.

`bun run format` (`bun fmt`) and `bun run format:check` (`bun fmt --check`) read `.oxfmtrc.json` directly (2-space indent, 100-column width, single quotes, sorted imports). `bun run check:fix` runs `lint:fix` followed by `format`. `src/index.css`, `agent/`, and `scripts/` are excluded from linting and formatting, while `agent/` and `scripts/` remain strictly typechecked.

`bun run architecture` (`scripts/check-file-size.ts`) enforces a hard **300-line cap** on every `.ts` and `.tsx` file in the repository. Split growing pages into focused submodules or feature slices instead of expanding one file. `bunfig.toml` preloads `test/setup.ts` (`localStorage` shim) for all `bun test` runs.

## Adding a page (additive checklist)

Add new features as Pro pages or hexagonal feature slices without rewriting existing Classic pages or `src/lib/api.ts`:

1. Create `src/pages/control/MyPage.tsx` (or `src/features/<capability>/{domain,application,infrastructure,ui}` for complex transports) using `bq`, `src/components/ui/*`, `usePolledData`, `useScopedState`, and `useServerActionGuard` / `useControlActionGuard`.
2. Lazy-load the component with `retryableLazy` and add its `<Route>` in `src/App.tsx`.
3. Add the destination to `NAV` in `src/components/layout/Sidebar.tsx` (which also registers it in `CommandPalette`), reusing or adding an icon in `src/components/ui/icons.tsx`.
4. Add the route title to `TITLES` in `src/components/layout/pageTitle.ts` (and a `NESTED_CRUMBS` entry in `src/components/layout/Topbar.tsx` if hierarchical). Route-completeness tests verify that `App.tsx`, `Sidebar.tsx`, and `pageTitle.ts` stay synchronized.
5. Drive any job-lifecycle controls from `src/lib/jobActions.ts::actionGates` rather than re-deriving state permissions, and add focused tests under `test/`.

::: warning Keep Classic pages untouched
Do not rewrite existing `src/pages/*` Classic pages or `src/lib/api.ts` for new capabilities. Put new or corrected behavior in Pro pages backed by `bq`. Check [Known issues](known-issues.md) before modifying unrelated code.
:::

## Coding conventions

- Poll with `usePolledData((signal) => bq.x(signal), deps)`. Render `LoadingState` on first load, `ErrorState` on first-load failure, and `OfflineBanner` above retained data on refresh failures.
- Acquire a lease via `useServerActionGuard` or `useControlActionGuard` before mutating, validate responses with `assertSuccessfulMutationResponse()`, call `refetch()`, guard destructive actions with `window.confirm`, and surface feedback inline plus via `toast.*`.
- Format numbers, bytes, and timestamps through `src/lib/format.ts`. Style with semantic Tailwind tokens (`bg-surface`, `text-muted`, `border-line`, `text-accent`, `text-success`, `text-warning`, `text-danger`), `.tnum` on numeric columns, and monospace on IDs.

## Dependency notes

A legacy Bunqueue alias stays pinned in `devDependencies` strictly as the historical SQLite fixture producer for `test:e2e:upgrade` (validating upgrades from older Bunqueue schemas), not as the bundled or default broker.

`docs/.vitepress/config.ts` compiles ```` ```mermaid ```` fences into a lazy-loaded client component (`securityLevel: 'strict'`, SSR container only), avoiding `vitepress-plugin-mermaid` peer conflicts while keeping Mermaid and KaTeX security fixes current.
