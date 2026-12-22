# agent/AGENTS.md

Rules for editing the local Bun control agent under `agent/`.

## Security boundaries (fail closed)

- Direct agent listener (`agent/index.ts`) binds `127.0.0.1` only.
- Enforce all 5 gates in `agent/server/policy.ts`: locked CORS (never `*`), Origin allowlist (`403` before `ProcessManager` and before `OPTIONS 204`), Host allowlist (blocks DNS rebinding), constant-time `AGENT_TOKEN` comparison, and bounded request bodies parsed before handler work.
- All process spawning (`Bun.spawn`) must be shell-free (argument array, never `sh -c`).
- SQLite inspection (`agent/db/`) and backup execution (`agent/backup/`) run inside timeout-enforced disposable worker processes; aborts and deadlines must terminate the child before releasing lifecycle leases.
- `agent/server/lifecycle.ts` owns the shared lifecycle gate so stop/restart and workflow/flow commands cannot race.
- `agent/manager/configStore.ts` writes saved config atomically (`fsync` + rename, `0600` file / `0700` dir). Never break startup failure on corrupt config.

## Native program

- Build with `--aot --aot-allow-code-from-disk` (`build:bin` and `validation.yml`). Never add `--trim`, and never drop the second flag: users' workflow modules are loaded from disk and would stop working. `scripts/standaloneFirstRun.ts` proves it on the exact artifact.
- `scripts/embedAssets.ts` stores the web files as `.gz`. Never embed them as `.js`: the compiler would turn them into machine code and add about 8 MB.
- `agent/bunqueueCli.ts` is the only place that knows how to run the included Bunqueue. The `builtin` command must stay on `127.0.0.1` unless `HOST` is set.

## Verification and coverage floors

- Typecheck with `bun run typecheck:agent` (`tsconfig.agent.json`).
- Keep every file at or below 300 lines (`bun run architecture`).
- Critical per-module coverage floors are strictly enforced in `scripts/criticalCoveragePolicy.ts` (`process.ts`, `configStore.ts`, `policy.ts`, `lifecycle.ts`, `managedRuntime.ts`, `processWorker.ts`, `queryTimeout.ts`, `exportTimeout.ts`). Never lower them.
- Verify real runtime behavior with `bun run test:e2e` and `bun run test:runtime` when changing process, TLS, SQLite, Flow, Workflow, or backup code.
