# GitHub Copilot Instructions

Follow [AGENTS.md](../AGENTS.md) and the scoped guides in `src/AGENTS.md`, `agent/AGENTS.md`, and `docs/AGENTS.md`.

Key constraints to enforce in every change and review:

- Run `bun run agent:check` (`bun fmt`, `bun run architecture`, `bun run check`, `bun run harness`) and targeted `bun test` suites.
- Keep every `.ts` and `.tsx` file at or below 300 lines with 0 `bun lint` warnings/errors.
- Preserve fail-closed safety gates (`shared/flowOperationPolicy.ts`, `src/lib/jobActions.ts`) and memory-only secret handling.
- Do not hardcode Bun, Bunqueue, or dashboard patch version numbers in UI copy or docs, and keep docs free of em/en dashes.
- Bump `package.json` `version` and update `CHANGELOG.md` before merging to `main`.
