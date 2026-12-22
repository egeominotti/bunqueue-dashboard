---
title: Components & stores
description: Look up the layout shell, UI primitives, Zustand stores, and shared hooks under src/components and src/lib, with what each one does.
---

# Components, stores & shared lib

This reference covers the layout shell, UI primitives, Zustand stores, and non-API helpers under `src/components/` and `src/lib/`.

[Architecture](/architecture#data-flow) explains how data flows through them, and [Pages & Routes](/pages) shows where each page mounts.

## Layout shell (`src/components/layout/`)

Every route in `src/App.tsx` renders inside `AppLayout.tsx`.

| File | Role |
| --- | --- |
| `AppLayout.tsx` | Root shell (`flex h-screen`) that arranges `Sidebar`, `Topbar`, and a scrollable `<main>` with `<Outlet/>`. Mounts `CommandPalette`, `AuthGate`, `Toaster`, and `AlertEngine`. |
| `Sidebar.tsx` | Renders the main menu on desktop and in an off-canvas mobile drawer with focus trapping. An entry with related pages opens on those pages or with its arrow. |
| `navigation.ts` | `NAV`, the 36 destinations under 12 main entries, and `locateInNav()`. The sidebar, `CommandPalette`, and the breadcrumbs read it. |
| `Topbar.tsx` | Sticky header with nested breadcrumbs or `titleFor(pathname)`. Holds the mobile drawer toggle, `ActiveNodePill` (below `lg`), the live-demo badge, the Command Palette button, and the Settings link. |
| `pageTitle.ts` | `TITLES` for all 45 static routes, plus dynamic `/queues/:name` and `/queues-classic/:name` titles. `useDocumentTitle()` syncs `document.title`. |
| `CyberKeybar.tsx` | Quick-view tab bar for eight routes. Keys `1` to `8` switch views and `:` opens the Command Palette. |
| `ReadOnlyNotice.tsx` | `ReadOnlyBanner` (full-width strip under the keybar) and `ReadOnlyChip` (topbar), shown when the server runs with `DASHBOARD_READ_ONLY`. Both read `useReadOnlyDashboard()` from `src/lib/governance.ts`. |
| `ConnectionBadge.tsx` | Polls `serverInfoApi.health()` (`src/lib/bq/serverApi.ts`) every 15 s and offers a live profile `<select>` switcher. |
| `ThemeSwitcher.tsx` | Segmented control for the Cyber, Dark, and Light themes. |
| `SidebarFooter.tsx` | Identity card with the active profile name, host, configured node count, and a Settings shortcut. Adds an install prompt when `isDemo()` is true. |
| `StatusFooter.tsx` | Bottom status bar with the profile name, host, refresh interval, current path, and clock setting. Hidden below `sm`. |

| Shell detail | Behavior |
| --- | --- |
| `AppLayout` accessibility | Skip-to-content link and a nested `<main>` scroll reset (`useRouteScrollReset`) |
| `AppLayout` boundaries | App-wide and per-page `ErrorBoundary` (reset on `location.key`), and `<Suspense fallback={<PageSkeleton />}>` |
| `AppLayout` modals | Modal focus arbitration through `globalModalStore` |
| `Sidebar` extras | `AlertBreachBadge` (live breach count from `useAlertRuntimeStore`), `ConnectionBadge`, `ThemeSwitcher`, `SidebarFooter` |
| `Topbar` breadcrumbs | `breadcrumbFor` covers `/jobs/bulk-add`, `/metrics/history`, `/workflows/*`, and the queue detail routes |
| `pageTitle.ts` fallbacks | `titleFor(pathname)` returns `'Page not found'` for unknown paths. `decodeURIComponent` runs inside `try/catch`. |
| `ConnectionBadge` states | `connecting`, `connected`, `degraded` (HTTP `503` with `ok: false`), `offline` |
| `CyberKeybar` views | `/`, `/queues`, `/workers`, `/cron`, `/dlq`, `/logs`, `/workflows`, `/fleet` |

### App-wide overlays (`src/components/`)

| File | Role |
| --- | --- |
| `CommandPalette.tsx` | Opens on `Cmd/Ctrl-K` or the `command-palette:open` event. Multi-token search across `NAV` destinations, configured profiles, direct jumps, and actions. |
| `AuthGate.tsx` | Handles `auth:required` events, scoped separately to server and agent `401` failures. |
| `AlertEngine.tsx` | Mounted once in the shell. Loads `AlertEngineRunner` (and with it `useAlertEngine()`) only when at least one alert rule is enabled. |
| `ErrorBoundary.tsx` | Recoverable error boundary, reset on any navigation through `location.key`. |

`CommandPalette` claims `globalModalStore` priority `80`. `AuthGate` claims priority `100`, so a keyboard shortcut cannot preempt a credential challenge.

## UI primitives (`src/components/ui/`)

The UI kit has zero external component or icon dependencies. Everything is Tailwind CSS tokens and inline SVG.

| File | Exports | Behavior |
| --- | --- | --- |
| `AreaChart.tsx` | `AreaChart`, `ChartSeries` | Pure-SVG memoized multi-series line and area chart with pointer hover crosshairs and a floating readout tooltip. Used by `MetricsPro`, `Benchmark`, and `QueueDetailPro`. |
| `Button.tsx` | `Button`, `IconButton` | `Button` variants `default`, `ghost`, `accent`, `danger`, `warning`, `success`, in sizes `sm` and `md`. `IconButton` is a 32 px square action button. |
| `Card.tsx` | `Card`, `CardHeader`, `SectionTitle` | Bordered surface container (`padded={false}` for full-bleed tables). Header bar with an optional icon and a right-aligned action slot. |
| `CopyButton.tsx` | `CopyButton` | Copies with `navigator.clipboard.writeText`, and falls back to a hidden-textarea `execCommand('copy')` on plain-HTTP origins. Flashes a green checkmark or a red `✕` for 1.5 s. |
| `DotMatrixSparkline.tsx` | `DotMatrixSparkline` | Pure-SVG dot-matrix throughput chart with a fixed grid of square dots. |
| `feedback.tsx` | `Spinner`, `LoadingState`, `SkeletonBlock`, `PageSkeleton`, `EmptyState`, `OfflineBanner`, `ErrorState` | Loading, skeleton, empty, stale-snapshot (amber banner), and error states. |
| `form.tsx` | `Label`, `Field`, `Input`, `Select`, `Toggle`, `SegmentedControl` | Accessible form primitives. `Field` wires `label` to its input with `useId`, and `Toggle` uses `role="switch"`. |
| `icons.tsx` | `Icon*` (33 icons) | Inline SVG icons that share one `<Icon>` wrapper (`stroke="currentColor"`, `strokeWidth="1.75"`). |
| `PageHeader.tsx` | `PageHeader` | Page title, optional live green `StatusDot`, description, right-aligned `actions`, and an optional `back` link. |
| `Pagination.tsx` | `Pagination` | Shared 0-based table pager with a known-total mode (`total`) and an unknown-total mode (`hasNext`). Hides itself when one page fits. |
| `SafeLink.tsx` | `SafeLink` | Renders a React Router `<Link>` inside a router context, and a plain `<a href>` in isolated tests. |
| `SearchInput.tsx` | `SearchInput` | Clearable filter input with an optional search icon. The inline `×` button restores focus, and Escape clears the field. |
| `SegmentedBar.tsx` | `SegmentedBar`, `BarSegment` | Segmented block bar with a stippled empty track, in sizes `xs`, `sm`, and `md`. |
| `StatCard.tsx` | `StatCard`, `StatTone` | Metric card with label, tabular value, optional hint, and `compact` mode. Tones: `default`, `green`, `red`, `blue`, `amber`, `accent`, `cyan`. |
| `StatusBadge.tsx` | `StatusBadge`, `StatusDot` | Canonical state-to-color marker for job, workflow, and event states. Shows `unknown` when `status` is empty or undefined. |
| `Toaster.tsx` | `Toaster` | Fixed bottom-right `aria-live="polite"` toast stack backed by `toastStore`. Stays mounted when empty, so screen readers announce the first toast. |

| Primitive detail | Behavior |
| --- | --- |
| `AreaChart` sanitizing | `NaN`, `Infinity`, and negative values become `0` (`clampNonNegative`), so a bad point never breaks an SVG path |
| `Button` busy state | Callers set `disabled={busy}` |
| `CopyButton` accessibility | Polite live-region announcement and focus restoration |
| `SegmentedControl<T>` | Type-checked option tabs |
| Polled page render order | `loading && !data`, then `error && !data`, then content, with `OfflineBanner` when `error && data` |
| `StatusBadge` job states | `waiting`, `active`, `completed`, `failed`, `delayed`, `prioritized`, `paused`, `waiting-children`, `stalled` |

## Stores (`src/components/dashboard/stores/`) {#stores}

Eight Zustand stores hold global client state: five persist to `localStorage` and three live in memory only. No store writes a credential to disk.

- Guarded stores write through `resilientStateStorage.ts`.
- `test/setup.ts` shims `localStorage`, so stores import cleanly under `bun test`.

### Persisted stores

| Store | Persisted data | Kept in memory only |
| --- | --- | --- |
| `connectionStore.ts` | Up to 32 canonical broker profiles (`id`, `name`, `baseUrl`, `agentBaseUrl`), `activeProfileId`, and `refreshMs` | Server `token` and `agentToken` per profile |
| `themeStore.ts` | `{ theme: 'cyber' \| 'dark' \| 'light' }` | None |
| `displayStore.ts` | `{ timeZone: 'local' \| 'utc' }` (storage key `bq-dash-display`) | None |
| `alertsStore.ts` | Threshold rules and non-secret channel metadata for `/alerts` | Webhook and Slack destination URLs |
| `s3Store.ts` | Non-secret S3 bucket, region, endpoint, interval, retention, and prefix drafts for `S3BackupPro` | `accessKeyId`, `secretAccessKey`, and `sessionToken` |

| Store | Notes |
| --- | --- |
| `connectionStore.ts` | Schema v4 through `connectionPersistence.ts`. Migrating a v1 to v3 blob never restores old tokens. |
| `connectionStore.ts` | `captureConnectionProfileTarget()` freezes an immutable profile and credential snapshot for multi-step commands. |
| `themeStore.ts` | Exposes `THEMES` metadata, `cycle()`, and `setTheme()`. `applyTheme()` updates `data-theme` and `color-scheme`. |
| `themeStore.ts` | Storage v2 migrates the v1 `'dark'` value (the cyber look) to `'cyber'`. `initTheme()` and an inline script in `index.html` apply the same migration before first paint. |
| `displayStore.ts` | `setTimeZone()` also updates `src/lib/displayTimeZone.ts`, which `formatDateTime` and the process-log clock read at call time. |
| `displayStore.ts` | `AppLayout` remounts the page when the value changes, so every timestamp redraws. |
| `s3Store.ts` | `partialize` strips the credentials before each write. |

### Memory-only stores

| Store | Purpose |
| --- | --- |
| `globalModalStore.ts` | Arbitrates focus-trapping surfaces so two modals never compete. Exports `mayRestoreModalFocus()`. |
| `toastStore.ts` | Transient feedback stack capped at 5 visible toasts, with a 4 s TTL for `info` and `success` and 8 s for `error`. Exports `toast.success()`, `toast.error()`, and `toast.info()` for non-React call sites. |
| `alertRuntimeStore.ts` | `useAlertRuntimeStore` holds the currently breaching alerts for the sidebar badge. It is separate from `useAlertEngine.ts` to keep the engine out of the initial bundle. |

Modal priority in `globalModalStore.ts`, highest first:

| Owner | Priority |
| --- | --- |
| `authentication` | 100 |
| `command-palette` | 80 |
| `database-row` | 40 |
| `mobile-navigation` | 20 |

## Shared hooks and utilities (`src/lib/`)

| Module | Purpose |
| --- | --- |
| `usePolledData.ts` | Self-scheduling polling hook whose first fetch always runs (`createPollGate`). [Architecture](/architecture#data-flow) lists its pause, identity, and stale-data rules. |
| `useScopedState.ts` | Synchronously resets local component state to `initial` whenever `scope` changes. Avoids stale-frame flashes and cascading `useEffect` resets. |
| `useActivityStream.ts` | Subscribes to `/events` or `/events/queues/:q` through `sse.ts`, and keeps 250 recent events and cumulative counters. [Architecture](/architecture#data-flow) lists its timers and reconnect rules. |
| `rollingRate.ts` | `RollingRateCounter`: O(1) rolling-window event rate over circular `Uint32Array` buckets (default 5,000 ms window, 100 ms buckets). Also normalizes untrusted SSE job payloads. |
| `sse.ts` | Fetch-based SSE frame parser with `Authorization: Bearer` headers, `Last-Event-ID` replay, and strict `Content-Type: text/event-stream` validation. |
| `useThroughputSeries.ts` | Independent 1 s `bq.overview()` sampler. Returns `{ push, complete, fail, depth }` rolling windows and `depthTrend()` (`draining`, `accumulating`, `steady`). |
| `useAlertEngine.ts` | Evaluates enabled `alertsStore` rules every 15 s against live server metrics. Edge-triggered breaches, per-rule cooldowns, toasts, and optional browser `Notification` delivery. |
| `usePageShortcuts.ts` | `/` focuses the page filter input and `r` calls `onRefresh`. Disabled while typing in an editable element or while any modal is open. |
| `useCyberListNav.ts` | Keyboard row navigation for tables: `j`, `k`, or the arrow keys move, `Enter` inspects, and `d` is an optional secondary shortcut. Pauses while a modal or editable field is active. |
| `useControlActionGuard.ts`, `useServerActionGuard.ts` | Synchronous ref-level and module-level mutexes that block same-tick double submissions and invalidate UI ownership on unmount, target switch, or credential change. `useServerActionGuard` also exports `assertSuccessfulMutationResponse()`. |
| `governance.ts` | Read-only mode for the browser: `useReadOnlyDashboard()`, `isReadOnlyDashboard()`, and `confirmAction()`, which refuses up front in read-only mode. |
| `jobActions.ts` | Re-exports `shared/flowOperationPolicy.ts::actionGates`, the single source of truth for job action gating in `JobInspector` and `JobsPro`. |
| `routePrefetch.ts` | `ROUTE_LOADERS`, the lazy-import registry shared by `App.tsx` and the hover or focus prefetch in `Sidebar.tsx`. |
| `exportFile.ts` | Dependency-free download helpers: `downloadFile`, `downloadJson`, `toCsv`, `downloadCsv`. RFC 4180 quoting, spreadsheet formula-injection prefixing, and delayed blob URL revocation for large exports. |
| `format.ts` | Number, percentage, datetime, relative-time, duration, uptime, byte, and error-rate formatters, tested in `test/format.test.ts`. |
| `cn.ts`, `cloneJob.ts`, `cronPreview.ts`, `retryableLazy.ts`, `useRouteScrollReset.ts` | Single-purpose helpers: class joining, Job Inspector cloning, browser-local cron run previews, retryable route chunks, and nested `<main>` scroll resets. |
