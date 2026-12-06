---
title: Components & stores
description: "Reference for the dashboard layout shell, UI primitives, Zustand stores, and shared hooks under src/components and src/lib."
---

# Components, stores & shared lib

This page documents the layout shell, UI primitives, Zustand stores, and non-API helpers under `src/components/` and `src/lib/`. See [Architecture](architecture.md) for how data flows through them and [Pages & routes](pages.md) for where each page mounts.

## Layout shell (`src/components/layout/`)

Every route in `src/App.tsx` renders inside `AppLayout.tsx`, which arranges `Sidebar`, `Topbar`, and a scrollable `<main>` holding `<Outlet/>`.

| File | Role |
| --- | --- |
| `AppLayout.tsx` | Root shell (`flex h-screen`). Provides a skip-to-content link, nested `<main>` scroll reset (`useRouteScrollReset`), app-wide and per-page `ErrorBoundary` wrappers (resetting on `location.key`), `<Suspense fallback={<PageSkeleton />}>`, and modal focus arbitration through `globalModalStore`. Mounts `CommandPalette`, `AuthGate`, `Toaster`, and `AlertEngine`. |
| `Sidebar.tsx` | Exports `NAV` (35 destinations across six groups), shared with `CommandPalette`. Renders desktop navigation, an off-canvas mobile drawer with focus trapping, `AlertBreachBadge` (live breach count from `useAlertRuntimeStore`), `ConnectionBadge`, `ThemeSwitcher` (Cyber / Dark / Light segmented control), and `SidebarFooter`. |
| `pageTitle.ts` | Defines `TITLES` for all 46 static routes plus dynamic `/queues/:name` and `/queues-classic/:name` handling (with `try/catch` around `decodeURIComponent`). `titleFor(pathname)` returns `'Page not found'` for unknown paths, and `useDocumentTitle()` syncs `document.title`. |
| `Topbar.tsx` | Sticky header showing nested breadcrumbs (`breadcrumbFor` covers `/jobs/bulk-add`, `/metrics/history`, `/workflows/*`, and queue detail routes) or `titleFor(pathname)`. Includes the mobile drawer toggle, `ActiveNodePill` (shown below `lg`), live-demo badge, Command Palette button, and Settings link. |
| `ReadOnlyNotice.tsx` | `ReadOnlyBanner` (full-width strip under the keybar) and `ReadOnlyChip` (topbar), shown when the server runs with `DASHBOARD_READ_ONLY`. Both read `useReadOnlyDashboard()` from `src/lib/governance.ts`. |
| `ConnectionBadge.tsx` | Polls `api.health()` every 15 s and displays `connecting`, `connected`, `degraded` (HTTP 503 `ok: false`), or `offline` alongside a live profile `<select>` switcher. |
| `SidebarFooter.tsx` | Bottom identity card showing active profile name, host, configured node count, and Settings shortcut (plus a demo-only install prompt when `isDemo()` is true). |

App-wide overlays live directly under `src/components/`:

- `CommandPalette.tsx` (`Cmd/Ctrl-K` or `command-palette:open` event): multi-token search across `NAV` destinations, configured profiles, direct jumps, and actions. Claims `globalModalStore` priority `80`.
- `AuthGate.tsx`: handles `auth:required` events scoped separately to server vs agent 401 failures. Claims priority `100` so keyboard shortcuts cannot preempt a credential challenge.
- `AlertEngine.tsx`: mounts `useAlertEngine()` once at shell level.
- `ErrorBoundary.tsx`: recoverable error boundary reset on any navigation via `location.key`.

## UI primitives (`src/components/ui/`)

The UI kit has zero external component or icon dependencies. Everything is built with Tailwind CSS tokens and inline SVG.

| File | Exports | Behavior |
| --- | --- | --- |
| `AreaChart.tsx` | `AreaChart`, `ChartSeries` | Pure-SVG memoized multi-series line and area chart. Used in three places: `MetricsPro`, `Benchmark`, and `QueueDetailPro`. Supports pointer hover crosshairs with a floating readout tooltip and sanitizes `NaN`, `Infinity`, and negative values to `0` (`clampNonNegative`) so bad points never break SVG paths. |
| `Button.tsx` | `Button`, `IconButton` | `Button` variants: `default`, `ghost`, `accent`, `danger`, `warning`, `success` (`sm`, `md`). `IconButton` renders a 32 px square action button. Callers manage `disabled={busy}`. |
| `Card.tsx` | `Card`, `CardHeader`, `SectionTitle` | Bordered surface container (`padded={false}` for full-bleed tables) and header bar with optional icon and right-aligned action slot. |
| `CopyButton.tsx` | `CopyButton` | Copies via `navigator.clipboard.writeText`, falling back to a hidden-textarea `execCommand('copy')` on plain-HTTP origins. Flashes a green checkmark on success or a red `✕` on failure for 1.5 s, with a polite live-region announcement and focus restoration. |
| `feedback.tsx` | `Spinner`, `LoadingState`, `SkeletonBlock`, `PageSkeleton`, `EmptyState`, `OfflineBanner`, `ErrorState` | Standard loading, skeleton, empty, stale-snapshot amber banner, and error states. Polled pages check `loading && !data`, then `error && !data`, then render content (with `OfflineBanner` if `error && data`). |
| `form.tsx` | `Label`, `Field`, `Input`, `Select`, `Toggle`, `SegmentedControl` | Accessible form primitives. `Field` wires `label` to input with `useId`; `Toggle` uses `role="switch"`; `SegmentedControl<T>` provides type-checked option tabs. |
| `icons.tsx` | `Icon*` (32 icons) | Inline SVG icons sharing one `<Icon>` wrapper (`stroke="currentColor"`, `strokeWidth="1.75"`). |
| `PageHeader.tsx` | `PageHeader` | Page title, optional live green `StatusDot`, description, right-aligned `actions`, and optional `back` link. |
| `Pagination.tsx` | `Pagination` | Shared 0-based table pager supporting known-total mode (`total`) and unknown-total mode (`hasNext`). Self-hides when one page fits. |
| `SafeLink.tsx` | `SafeLink` | Renders React Router `<Link>` when inside a router context and falls back to plain `<a href>` in isolated tests. |
| `SearchInput.tsx` | `SearchInput` | Clearable filter input with optional search icon, inline `×` clear button that restores focus, and Escape-to-clear keyboard support. |
| `StatCard.tsx` | `StatCard`, `StatTone` | Metric card with label, tabular value, optional hint, `compact` mode, and tone (`default`, `green`, `red`, `blue`, `amber`, `accent`). |
| `StatusBadge.tsx` | `StatusBadge`, `StatusDot` | Canonical state-to-color pill (`waiting`, `active`, `completed`, `failed`, `delayed`, `prioritized`, `paused`, `waiting-children`, `stalled`). Falls back to `unknown` when `status` is empty or undefined. |
| `Toaster.tsx` | `Toaster` | Fixed bottom-right `aria-live="polite"` toast stack backed by `toastStore`. Stays mounted even when empty so screen readers announce the first toast. |

## Stores (`src/components/dashboard/stores/`) {#stores}

Eight Zustand stores manage global client state: **six persisted** to `localStorage` (using `resilientStateStorage.ts` where guarded, never writing credentials to disk) and **two memory-only**. `test/setup.ts` shims `localStorage` so stores import cleanly under `bun test`.

### Persisted stores (6)

| Store | Persisted data | Memory-only exclusions |
| --- | --- | --- |
| `connectionStore.ts` | Up to 32 canonical broker profiles (`id`, `name`, `baseUrl`, `agentBaseUrl`), `activeProfileId`, and `refreshMs` (schema v4 via `connectionPersistence.ts`). `captureConnectionProfileTarget()` freezes an immutable profile + credential snapshot for multi-step commands. | Server `token` and `agentToken` per profile. Migrating v1-v3 blobs never restores old tokens. |
| `themeStore.ts` | `{ theme: 'cyber' \| 'dark' \| 'light' }` with `THEMES` metadata, `cycle()`, and `setTheme()`. `applyTheme()` updates `data-theme` and `color-scheme`. Storage v2 migrates the v1 `'dark'` value (the cyber look) to `'cyber'`. `initTheme()` runs before first paint alongside an inline script in `index.html` that applies the same migration. | None. |
| `displayStore.ts` | `{ timeZone: 'local' \| 'utc' }` (storage `bq-dash-display`). `setTimeZone()` also updates `src/lib/displayTimeZone.ts`, which `formatDateTime` and the process-log clock read at call time. `AppLayout` remounts the page when it changes so every timestamp redraws. | None. |
| `alertsStore.ts` | Threshold rules and non-secret channel metadata for `/alerts`. | Webhook and Slack secret destination URLs. |
| `s3Store.ts` | Non-secret S3 bucket, region, endpoint, interval, retention, and prefix drafts for `S3BackupPro`. | `accessKeyId` and `secretAccessKey` (stripped by `partialize`). |

### Memory-only stores (2)

| Store | Purpose |
| --- | --- |
| `globalModalStore.ts` | Arbitrates focus-trapping surfaces so two modals never compete. Priority order: `authentication` (100), `command-palette` (80), `database-row` (40), `mobile-navigation` (20). Exports `mayRestoreModalFocus()`. |
| `toastStore.ts` | Transient feedback stack capped at 5 visible toasts (4 s TTL for `info`/`success`, 8 s for `error`). Exports the imperative `toast.success()`, `toast.error()`, and `toast.info()` helpers for non-React call sites. |

An additional runtime-only store, `useAlertRuntimeStore` in `src/lib/useAlertEngine.ts`, holds currently breaching alert IDs for the sidebar badge.

## Shared `src/lib/` hooks & utilities

| Module | Purpose |
| --- | --- |
| `usePolledData.ts` | Self-scheduling polling hook. Always runs its first fetch (`createPollGate`), pauses while hidden (`document.hidden`), pauses on HTTP 401, tags reads with `[activeProfileId, baseUrl, agentBaseUrl, token, agentToken]` + `deps`, aborts stale work, keeps last good data on refresh error, and skips re-renders when serialized JSON is unchanged. |
| `useScopedState.ts` | Synchronously resets local component state to `initial` whenever `scope` changes, avoiding stale-frame flashes and cascading `useEffect` resets. |
| `useActivityStream.ts` | Subscribes to `/events` or `/events/queues/:q` via `sse.ts`. Keeps 250 recent events, cumulative counters, demand-driven 150 ms batch flushes, a 1 s rate timer, visibility pausing, bounded reconnect backoff, and HTTP 401 stop. |
| `rollingRate.ts` | Exports `RollingRateCounter`: O(1) rolling-window event rate over fixed circular `Uint32Array` buckets (default 5,000 ms window / 100 ms buckets) driven by monotonic `performance.now()`. Also normalizes untrusted SSE job payloads. |
| `sse.ts` | Fetch-based SSE frame parser supporting `Authorization: Bearer` headers, `Last-Event-ID` replay, and strict `Content-Type: text/event-stream` validation. |
| `useThroughputSeries.ts` | Independent 1 s `bq.overview()` sampler returning `{ push, complete, fail, depth }` rolling windows and `depthTrend()` (`draining`, `accumulating`, `steady`). |
| `useAlertEngine.ts` | Evaluates enabled `alertsStore` rules every 15 s against live server metrics with edge-triggered breach detection, per-rule cooldowns, toasts, and optional browser `Notification` delivery. |
| `usePageShortcuts.ts` | Page keyboard ergonomics: `/` focuses the page filter input and `r` invokes `onRefresh`. Automatically disabled while typing in editable elements or when any modal is open. |
| `useControlActionGuard.ts` · `useServerActionGuard.ts` | Synchronous ref- and module-level mutexes that prevent same-tick double submissions and invalidate UI ownership on unmount, target switch, or credential change. `useServerActionGuard` also exports `assertSuccessfulMutationResponse()`. |
| `jobActions.ts` | Re-exports `shared/flowOperationPolicy.ts::actionGates`, the single source of truth for job action gating across `JobInspector` and `JobsPro`. |
| `exportFile.ts` | Dependency-free browser download helpers (`downloadFile`, `downloadJson`, `toCsv`, `downloadCsv`) with RFC-4180 quoting, spreadsheet formula-injection prefixing, and delayed blob URL revocation for large exports. |
| `format.ts` | Consistent number, percentage, datetime, relative-time, duration, uptime, byte, and error-rate formatters (tested in `test/format.test.ts`). |
| `cn.ts` · `cloneJob.ts` · `cronPreview.ts` · `retryableLazy.ts` · `useRouteScrollReset.ts` | Small single-purpose helpers for class joining, Job Inspector cloning, browser-local cron run previews, retryable route chunks, and nested `<main>` scroll resets. |
