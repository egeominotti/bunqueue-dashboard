---
title: Development
description: Set up the dashboard for local development, run the quality gates in order, and add a page without breaking the existing ones.
---

# Development

Set up a local checkout, run the dashboard with its control agent, and pass the same gates that CI runs.

## Before you start

- **Bun**, at the version pinned in `.bun-version`. `bun run version:check` fails on any drift.
- **Docker**, only for the PostgreSQL Fleet and MinIO suites.
- A Bunqueue server on `http://localhost:6790`, or start one later from **Server** in the dashboard.

To run a released build instead of the source, use [Quickstart](/quickstart) or [Choose a Setup](/deploy/).

## Steps

1. Install dependencies.

   ```bash
   bun install
   ```

2. Start the control agent and the Vite dev server together.

   ```bash
   bun start
   ```

3. Open `http://localhost:5273` and set the target broker in **Settings**.

4. After every change, run the fast inner loop and the tests you touched.

   ```bash
   bun run agent:check
   bun test <file>
   ```

5. Before you open a pull request, run the blocking gates.

   ```bash
   bun run quality:static
   bun run quality:unit
   bun run test:e2e:docs
   ```

6. When you touch transport, agent, or browser flows, run the full pipeline.

   ```bash
   bun run quality
   ```

## Check that it works

Open `http://localhost:5273`: the dashboard loads. `bun run agent:check` exits with code `0`.

## Run modes

| Command | What it starts |
| --- | --- |
| `bun start` | `scripts/dev.ts`: the control agent and Vite, as direct child processes |
| `bun run agent` | Only the control agent, on `127.0.0.1:6800` |
| `bun dev` | Only Vite, on `http://localhost:5273` (`strictPort: true`) |

- `bun start` spawns both processes without a `bun run` wrapper, so `SIGTERM` reaches them. Shutdown drains for up to 35 s.
- In dev mode, Vite proxies `/api/*` to `http://localhost:6790`.
- Set target brokers in **Settings**, or through `VITE_BUNQUEUE_URL`.
- [Control Agent](/agent#configuration) lists the agent environment variables.

## Quality gates

`bun run quality` runs six blocking stages in order. CI (`.github/workflows/ci.yml`), Release, Docker, and Pages run the same stages.

| Stage | Scripts | Scope |
| --- | --- | --- |
| `quality:static` | `version:check`, `architecture`, `check`, `harness`, `build`, `size`, `docs:build`, `audit:high` | Static checks, production build, bundle budget, docs build, and dependency audit. |
| `quality:unit` | `test:coverage` | `bun test` with aggregate logic floors (**88% lines**, **89% functions**), per-module critical floors (`scripts/criticalCoveragePolicy.ts`), and the module inventory (`scripts/check-test-inventory.ts`). |
| `quality:runtime-a` | `test:e2e:tls`, `test:e2e:upgrade`, `test:e2e:flow`, `test:e2e:workflow` | Real Bunqueue TLS bridges, SQLite upgrade migration, FlowProducer and Flow Job contracts, and Workflow Engine runtime controls. |
| `quality:runtime-b` | `test:e2e:queue-operations`, `test:e2e:postgres-fleet` | Queue SDK bridge, plus three authenticated brokers and agents that share PostgreSQL. Needs Docker. |
| `quality:runtime-c` | `test:package`, `test:runtime` | Packs the npm tarball, installs it in a clean consumer outside the repo, and tests the packaged bin and the source standalone server. |
| `quality:runtime-d` | `test:soak` | Short database and control-agent resilience run: 100,000 rows, at least 30 s. |

### Static checks

| Script | Gate |
| --- | --- |
| `bun run version:check` | Pinned Bun version and Playwright container image. Fails on drift. |
| `bun run architecture` | Hard **300-line cap** on every `.ts` and `.tsx` file (`scripts/check-file-size.ts`). Split a growing file into submodules or a feature slice. |
| `bun run check` | `typecheck`, then `lint`, then `format:check`. |
| `bun run harness` | Route parity, no em or en dashes, no hardcoded versions, and the VitePress contracts. |
| `bun run build` | Typecheck and production Vite build. |
| `bun run size` | JavaScript bundle budget: **230 KB** gzip for the initial load, and 1200 KB gzip across all chunks. |
| `bun run docs:build` | VitePress build and dead-link check. |
| `bun run audit:high` | Blocking HIGH and CRITICAL dependency audit. Zero ID exceptions: transitive fixes are pinned in `overrides`. |

Bun is pinned in `.bun-version`, `package.json`, `bun-types`, the Docker base images, and the CI workflows.

`bunfig.toml` preloads `test/setup.ts`, a `localStorage` shim, for every `bun test` run. [Testing & Verification](/testing) has the coverage policy, ports, and soak commands.

### Browser suites

Playwright suites run separately from `bun run quality`.

```bash
bun run test:e2e:browser:install
bun run test:e2e:browser
bun run test:e2e:browser:managed
bun run test:e2e:browser:postgres-fleet
bun run test:e2e:docs
```

## Typecheck, lint, and format

| Command | What it runs |
| --- | --- |
| `bun run typecheck` | Native `bun check --no-script` across four configs |
| `bun run lint` | Native `bun lint --no-script` with `.oxlintrc.json` |
| `bun run lint:fix` | `bun lint --no-script --fix` |
| `bun run format` | `bun fmt` |
| `bun run format:check` | `bun fmt --check` |
| `bun run check:fix` | `lint:fix`, then `format` |

| Config | Covers |
| --- | --- |
| `tsconfig.json` | `src/` |
| `tsconfig.agent.json` | `agent/` and `scripts/`, without the generated `scripts/embedded.gen.ts` |
| `tsconfig.examples.json` | `examples/` |
| `tsconfig.e2e.json` | `e2e/` and the Playwright configs |

| Tool | Rules |
| --- | --- |
| `bun lint` | `typeAware: true`, plugins `eslint`, `typescript`, `unicorn`, `oxc`, `react`, `jsx-a11y`, and `reportUnusedDisableDirectives: "error"` |
| Local rule | `dashboard-policy/no-implicit-any-let` |
| Lint budget | 0 errors and 0 warnings |
| Build-failing rules | Rules of Hooks, immutability, and unused disable directives |
| Warning-level rules | React Compiler adoption rules: `refs`, `set-state-in-effect`, `purity`, `preserve-manual-memoization` |
| Formatter | `.oxfmtrc.json`: 2-space indent, 100-column width, single quotes, sorted imports |
| Exclusions | `src/index.css`, `agent/`, and `scripts/` are excluded from linting and formatting. `agent/` and `scripts/` stay strictly typechecked. |

## Add a page

1. Create `src/pages/control/MyPage.tsx`, or a slice under `src/features/<capability>/{domain,application,infrastructure,ui}` for a complex transport.
2. Register the lazy loader in `src/lib/routePrefetch.ts` (`ROUTE_LOADERS` and `PATH_TO_LOADER`).
3. Add the `<Route>` in `src/App.tsx` with `retryableLazy(ROUTE_LOADERS.<name>)`.
4. Add the destination to `NAV` in `src/components/layout/Sidebar.tsx`. Reuse or add an icon in `src/components/ui/icons.tsx`.
5. Add the title to `TITLES` in `src/components/layout/pageTitle.ts`, and a `NESTED_CRUMBS` entry in `src/components/layout/Topbar.tsx` for a nested route.
6. Add focused tests under `test/`.

- Build the page with `bq`, `src/components/ui/*`, `usePolledData`, `useScopedState`, and `useServerActionGuard` or `useControlActionGuard`.
- `NAV` also registers the destination in `CommandPalette`.
- `bun run harness` and the route-completeness tests fail when `App.tsx`, `Sidebar.tsx`, `pageTitle.ts`, and `routePrefetch.ts` drift apart.
- Drive job-lifecycle controls from `src/lib/jobActions.ts::actionGates`. Never re-derive state permissions.

::: warning Keep Classic pages untouched
Do not rewrite the Classic pages under `src/pages/*` or `src/lib/api.ts` for a new capability. Put new or corrected behavior in a Pro page backed by `bq`, and check [Known Issues](/known-issues) before you modify unrelated code.
:::

## Coding conventions

| Topic | Convention |
| --- | --- |
| Polling | `usePolledData((signal) => bq.x(signal), deps)` |
| Render states | `LoadingState` on first load, `ErrorState` on a first-load failure, and `OfflineBanner` above retained data on a refresh failure |
| Mutations | Acquire a lease with `useServerActionGuard` or `useControlActionGuard`, validate with `assertSuccessfulMutationResponse()`, then call `refetch()` |
| Confirmation | `confirmAction` from `src/lib/governance.ts` for state-changing actions. Local-only actions may keep `window.confirm`. |
| Feedback | Inline, plus `toast.*` |
| Formatting | Numbers, bytes, and timestamps go through `src/lib/format.ts` |
| Styling | Semantic Tailwind tokens: `bg-surface`, `text-muted`, `border-line`, `text-accent`, `text-success`, `text-warning`, `text-danger` |
| Numbers and IDs | `.tnum` on numeric columns, monospace on IDs |

## Limits

- **Release rule.** Before you merge to `main`, bump `version` in `package.json` and add the matching dated section and comparison links to `CHANGELOG.md`. The release workflow reads both.
- **Coverage floors only go up.** Never lower the floors in `scripts/check-coverage.ts` or `scripts/criticalCoveragePolicy.ts` to make a change pass.
- **Legacy Bunqueue alias.** One older Bunqueue release stays pinned in `devDependencies`. It only produces the historical SQLite fixture for `test:e2e:upgrade`, and it is not the bundled or default broker.
- **Mermaid rendering.** `docs/.vitepress/config.ts` compiles `mermaid` fences into a lazy-loaded client component (`securityLevel: 'strict'`, SSR container only). This avoids `vitepress-plugin-mermaid` peer conflicts and keeps Mermaid and KaTeX security fixes current.

## Related

- [Testing & Verification](/testing): suites, ports, coverage policy, and soak commands.
- [Architecture](/architecture): how the parts fit together.
- [Pages & Routes](/pages): the route table you extend.
- [Components & Stores](/components): the UI kit, stores, and hooks.
