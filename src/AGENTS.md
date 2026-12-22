# src/AGENTS.md

Rules for editing the React + Vite frontend under `src/`.

## Adding a new page (5-point checklist)

1. Add the page under `src/pages/control/` (or a hexagonal slice under `src/features/<capability>/{domain,application,infrastructure,ui}/`) using `src/lib/bq/*` (never `src/lib/api.ts`).
2. Register the lazy loader in `src/lib/routePrefetch.ts` (`ROUTE_LOADERS` and `PATH_TO_LOADER`).
3. Wire the `<Route>` in `src/App.tsx` using `retryableLazy(ROUTE_LOADERS.<name>)`.
4. Add the nav item in `src/components/layout/navigation.ts` (`NAV`), under the main entry it is about, and the title entry in `src/components/layout/pageTitle.ts` (`TITLES`).
5. Add unit tests covering the new module so `scripts/check-test-inventory.ts` passes.

## Performance and bundle discipline

- Keep the initial JS bundle well under `230 KB` gzip (`bun run size`).
- Never import `src/lib/api.ts`, `src/lib/bq.ts` barrel, or `src/lib/useAlertEngine.ts` into the shell (`AppLayout`, `Sidebar`, `Topbar`, `ConnectionBadge`). Use granular imports (`@/lib/bq/serverApi`, `@/components/dashboard/stores/alertRuntimeStore`).
- Use `usePolledData` (pauses when hidden and on HTTP 401) and `useScopedState` instead of cascading `useEffect` state resets.
- Wrap passive shell subcomponents in `memo` and keep chart/table updates allocation-light.

## Safety and UI conventions

- Gate job mutations exclusively through `src/lib/jobActions.ts::actionGates`.
- Acquire a lease (`useServerActionGuard` / `useControlActionGuard`) before mutations, validate with `assertSuccessfulMutationResponse`, confirm state-changing actions via `confirmAction` (`@/lib/governance`, which refuses up front in read-only mode) instead of `window.confirm`, and call `refetch()`. Local-only actions (browser profiles, alert rules, file pickers) may keep `window.confirm`.
- Timestamps go through `formatDateTime` / `zonedFormatter` (`@/lib/displayTimeZone`) so they follow the Local or UTC setting; exports use ISO-8601 UTC.
- Keep UI labels evergreen: never hardcode Bunqueue or Bun patch numbers in visible strings (read dynamic runtime versions from `/health` or `package.json` only where genuinely needed, such as `mcp/setup.ts`).
- Text is never smaller than `text-2xs` (`0.75rem`, 12 px); do not write one-off sizes such as `text-[0.7rem]`.
- Style with Tailwind semantic tokens (`bg-surface`, `text-muted`, `border-line`, `text-accent`, `text-success`, `text-warning`, `text-danger`) and `.tnum` on numeric values. Both Dark and Light themes must meet WCAG AA contrast.
