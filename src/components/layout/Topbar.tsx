import { memo } from 'react';
import { Link, useLocation } from 'react-router';
import { commandShortcutHint } from '@/components/commandPaletteCommands';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { nextTheme, themeLabel, useThemeStore } from '@/components/dashboard/stores/themeStore';
import { IconMenu, IconSearch } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { isDemo } from '@/lib/demo/isDemo';
import { CONNECTION_STATE_META, useConnectionHealthStore } from './connectionHealth';
import { titleFor, useDocumentTitle } from './pageTitle';
import { ReadOnlyChip } from './ReadOnlyNotice';

const DEMO = isDemo();

interface Breadcrumb {
  parentLabel: string;
  parentTo: string;
  current: string;
}

const NESTED_CRUMBS: Record<string, Breadcrumb> = {
  '/jobs/bulk-add': { parentLabel: 'Jobs', parentTo: '/jobs', current: 'Bulk Add' },
  '/metrics/history': { parentLabel: 'Metrics', parentTo: '/metrics', current: 'Metric history' },
  '/workflows/executions': {
    parentLabel: 'Workflows',
    parentTo: '/workflows',
    current: 'Executions',
  },
  '/workflows/waiting': {
    parentLabel: 'Workflows',
    parentTo: '/workflows',
    current: 'Waiting & Signals',
  },
  '/workflows/compensation': {
    parentLabel: 'Workflows',
    parentTo: '/workflows',
    current: 'Compensation',
  },
  '/workflows/archive': {
    parentLabel: 'Workflows',
    parentTo: '/workflows',
    current: 'Archive',
  },
};

function breadcrumbFor(pathname: string): Breadcrumb | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const lower = normalized.toLowerCase();
  if (Object.hasOwn(NESTED_CRUMBS, lower)) return NESTED_CRUMBS[lower];
  const classic = lower.startsWith('/queues-classic/');
  if (classic || lower.startsWith('/queues/')) {
    const raw = normalized.slice(classic ? '/queues-classic/'.length : '/queues/'.length);
    if (!raw || raw.includes('/')) return null;
    let name = raw;
    try {
      name = decodeURIComponent(name);
    } catch {}
    return {
      parentLabel: classic ? 'Queues (classic)' : 'Queues',
      parentTo: classic ? '/queues-classic' : '/queues',
      current: name,
    };
  }
  return null;
}

const ActiveNodePill = memo(function ActiveNodePill() {
  const profiles = useConnectionStore((s) => s.profiles);
  const activeProfileId = useConnectionStore((s) => s.activeProfileId);
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const activeProfile = profiles.find((profile) => profile.id === activeProfileId) ?? profiles[0];
  const name = activeProfile?.name ?? 'bunqueue';
  const health = CONNECTION_STATE_META[useConnectionHealthStore((s) => s.state)];
  return (
    <Link
      to="/settings"
      title={`Active node: ${name} (${baseUrl}), ${health.label}`}
      aria-label={`Active node: ${name}`}
      className="inline-flex max-w-44 items-center gap-1.5 rounded-sm border border-line bg-bg px-2 py-0.5 text-[0.786rem] text-muted transition-colors hover:border-line-cyan hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:hidden"
    >
      <span className={cn('size-1.5 shrink-0 rounded-full', health.dot)} aria-hidden="true" />
      <span className="truncate">{name}</span>
      <span className="sr-only">, {health.label}</span>
    </Link>
  );
});

const TopbarModeChip = memo(function TopbarModeChip() {
  const theme = useThemeStore((s) => s.theme);
  const cycle = useThemeStore((s) => s.cycle);
  return (
    <button
      type="button"
      onClick={cycle}
      title={`${themeLabel(theme)} theme. Switch to ${themeLabel(nextTheme(theme))}`}
      className="hidden items-center px-1.5 py-0.5 text-[0.786rem] text-faint transition-colors hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:inline-flex"
    >
      [{theme}]
    </button>
  );
});

export const Topbar = memo(function Topbar({
  onMenu,
  navOpen = false,
}: {
  onMenu?: (opener: HTMLButtonElement) => void;
  navOpen?: boolean;
}) {
  const { pathname } = useLocation();
  const pageTitle = titleFor(pathname);
  const crumb = breadcrumbFor(pathname);
  const shortcut = commandShortcutHint();
  useDocumentTitle(pageTitle);

  return (
    <header className="sticky top-0 z-10 flex h-10 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          aria-label="Open navigation"
          aria-expanded={navOpen}
          aria-controls="app-nav"
          onClick={(event) => onMenu?.(event.currentTarget)}
          className="-ml-1 flex size-8 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:hidden"
        >
          <IconMenu className="size-4" />
        </button>
        <span aria-hidden="true" className="text-xs font-bold text-accent lg:hidden">
          (\(\
        </span>
        {crumb ? (
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs">
            <Link
              to={crumb.parentTo}
              className="shrink-0 rounded-sm text-faint transition-colors hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {crumb.parentLabel}
            </Link>
            <span aria-hidden="true" className="text-line-strong">
              /
            </span>
            <span className="truncate font-semibold text-cyan" aria-current="page">
              {crumb.current}
            </span>
          </nav>
        ) : (
          <div className="flex min-w-0 items-center gap-2 truncate text-xs">
            <span className="truncate font-semibold text-fg">{pageTitle}</span>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs">
        <ActiveNodePill />
        {DEMO && (
          <span
            title="Showing canned sample data. No real bunqueue server is connected."
            className="hidden text-[0.786rem] font-bold uppercase tracking-wider text-accent sm:inline"
          >
            DEMO
          </span>
        )}
        <ReadOnlyChip />
        <TopbarModeChip />
        <span aria-hidden="true" className="hidden text-line-strong md:inline">
          │
        </span>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new window.Event('command-palette:open'))}
          title={`Command palette (${shortcut})`}
          aria-label="Open command palette"
          className="flex size-8 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:hidden"
        >
          <IconSearch className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new window.Event('command-palette:open'))}
          title={`Command palette (${shortcut})`}
          className="hidden items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-[0.786rem] text-muted transition-colors hover:bg-surface-2 hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:flex"
        >
          <span className="text-cyan">:cmd</span>
          <kbd className="text-[0.714rem] text-faint">{shortcut}</kbd>
        </button>
        <span aria-hidden="true" className="hidden text-line-strong sm:inline">
          │
        </span>
        <Link
          to="/settings"
          title="Settings"
          aria-label="bq settings"
          className="rounded-sm px-1.5 py-0.5 text-[0.786rem] font-bold text-accent transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          bq
        </Link>
      </div>
    </header>
  );
});
