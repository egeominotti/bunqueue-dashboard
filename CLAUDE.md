# CLAUDE.md

Read [AGENTS.md](./AGENTS.md) first. It is the canonical guide for architecture, invariants, verification commands, and release rules across all AI agents.

## Local subdirectory guides

Load the matching guide when editing inside a subsystem:

- Frontend UI, hooks, stores, and routes: [src/AGENTS.md](./src/AGENTS.md)
- Control agent, security gates, and SQLite/SDK workers: [agent/AGENTS.md](./agent/AGENTS.md)
- VitePress documentation and README: [docs/AGENTS.md](./docs/AGENTS.md)

## Quick commands

```bash
bun install
bun start                # Control agent (:6800) + Vite dev server (:5273)
bun run agent:check      # Fast inner loop: bun fmt + architecture + check + harness
bun run quality:static   # Full static, build, bundle budget, docs, and audit gate
bun run quality:unit     # Full unit tests + coverage + critical floors + inventory
bun run test:e2e:docs    # Playwright docs verification (desktop + mobile + Mermaid)
```

## Critical reminders

- Always use native `bun fmt`, `bun lint --no-script` and `bun check --no-script` (via `bun run check` / `bun run agent:check`).
- Never raise bundle size over the `230 KB` gzip initial budget (`bun run size`), and never lower coverage floors in `scripts/check-coverage.ts` or `scripts/criticalCoveragePolicy.ts`.
- Keep `bq.ts` / `src/lib/bq/*` strict on HTTP 200 `{ ok: false }` (only `health()` and `storage()` opt out where `ok` is a status flag).
- Before merging to `main`, bump `package.json` `version` and add the matching dated section plus comparison links in `CHANGELOG.md` (used directly by `.github/workflows/release.yml`).
