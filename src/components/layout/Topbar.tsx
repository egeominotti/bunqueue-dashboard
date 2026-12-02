import { memo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { commandShortcutHint } from '@/components/commandPaletteCommands';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { IconMenu, IconSearch } from '@/components/ui/icons';
import { isDemo } from '@/lib/demo/isDemo';
import { titleFor, useDocumentTitle } from './pageTitle';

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
  return (
    <Link
      to="/settings"
      title={`Active node: ${name} (${baseUrl})`}
      aria-label={`Active node: ${name}`}
      className="inline-flex max-w-36 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:hidden"
    >
      <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
      <span className="truncate">{name}</span>
    </Link>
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
    <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          aria-label="Open navigation"
          aria-expanded={navOpen}
          aria-controls="app-nav"
          onClick={(event) => onMenu?.(event.currentTarget)}
          className="-ml-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:hidden"
        >
          <IconMenu className="size-5" />
        </button>
        {crumb ? (
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
            <Link
              to={crumb.parentTo}
              className="shrink-0 rounded text-faint transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {crumb.parentLabel}
            </Link>
            <span aria-hidden="true" className="text-faint">
              /
            </span>
            <span className="truncate font-medium text-fg" aria-current="page">
              {crumb.current}
            </span>
          </nav>
        ) : (
          <div className="truncate text-sm text-muted">
            <span className="text-faint">{pageTitle}</span>
            <span className="mx-2 hidden text-faint sm:inline">·</span>
            <span className="hidden text-faint sm:inline">bunqueue</span>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <ActiveNodePill />
        {DEMO && (
          <span
            title="Showing canned sample data. No real bunqueue server is connected."
            className="hidden items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent sm:inline-flex"
          >
            <span className="size-1.5 rounded-full bg-accent" />
            Live demo
          </span>
        )}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('command-palette:open'))}
          title={`Command palette (${shortcut})`}
          aria-label="Open command palette"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:hidden"
        >
          <IconSearch className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('command-palette:open'))}
          title={`Command palette (${shortcut})`}
          className="hidden items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs text-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:flex"
        >
          <span>Search</span>
          <kbd className="rounded border border-line bg-surface-2 px-1 font-mono text-[10px]">
            {shortcut}
          </kbd>
        </button>
        <Link
          to="/settings"
          title="Settings"
          aria-label="bq settings"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-fuchsia-600 text-xs font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          bq
        </Link>
      </div>
    </header>
  );
});
