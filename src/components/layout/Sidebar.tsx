import { memo, useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useAlertRuntimeStore } from '@/components/dashboard/stores/alertRuntimeStore';
import { useThemeStore } from '@/components/dashboard/stores/themeStore';
import {
  IconAlerts,
  IconArrowRight,
  IconCron,
  IconDatabase,
  IconDlq,
  IconEye,
  IconJobs,
  IconLightning,
  IconLogs,
  IconMetrics,
  IconMoon,
  IconOverview,
  IconQueues,
  IconS3,
  IconSettings,
  IconSun,
  IconUsage,
  IconWorkers,
} from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { prefetchRoute } from '@/lib/routePrefetch';
import { ConnectionBadge } from './ConnectionBadge';
import { SidebarFooter } from './SidebarFooter';

export type NavItem = { to: string; label: string; icon: typeof IconOverview; end?: boolean };
export type NavGroup = { section: string | null; items: NavItem[] };

// The single source of truth for the app's navigation, also consumed by the
// command palette (Cmd/Ctrl-K) so new sections show up there automatically.
export const NAV: NavGroup[] = [
  {
    section: null,
    items: [
      { to: '/', label: 'Overview', icon: IconOverview, end: true },
      { to: '/fleet', label: 'Fleet', icon: IconWorkers, end: true },
    ],
  },
  {
    section: 'Queues',
    items: [
      { to: '/queues', label: 'Queues', icon: IconQueues, end: true },
      { to: '/jobs', label: 'Jobs', icon: IconJobs, end: true },
      { to: '/search', label: 'Global search', icon: IconEye, end: true },
      { to: '/failures', label: 'Failures', icon: IconDlq, end: true },
      { to: '/dlq', label: 'Dead Letter Queue', icon: IconDlq },
      { to: '/cron', label: 'Cron Jobs', icon: IconCron },
    ],
  },
  {
    section: 'Workflow',
    items: [
      { to: '/workflows', label: 'Overview', icon: IconOverview, end: true },
      { to: '/flows', label: 'Job Flows', icon: IconArrowRight, end: true },
      { to: '/workflows/executions', label: 'Executions', icon: IconJobs, end: true },
      { to: '/workflows/waiting', label: 'Waiting & Signals', icon: IconCron, end: true },
      { to: '/workflows/compensation', label: 'Compensation', icon: IconDlq, end: true },
      { to: '/workflows/archive', label: 'Archive', icon: IconDatabase, end: true },
    ],
  },
  {
    section: 'Monitoring',
    items: [
      { to: '/metrics', label: 'Metrics', icon: IconMetrics, end: true },
      { to: '/metrics/history', label: 'Metric history', icon: IconMetrics, end: true },
      { to: '/monitoring', label: 'Monitoring setup', icon: IconLightning, end: true },
      { to: '/workers', label: 'Workers', icon: IconWorkers },
      { to: '/logs', label: 'Logs', icon: IconLogs },
      { to: '/alerts', label: 'Alerts', icon: IconAlerts },
    ],
  },
  {
    section: 'Control',
    items: [
      { to: '/server', label: 'Server', icon: IconWorkers },
      { to: '/add-job', label: 'Add Job', icon: IconJobs },
      { to: '/jobs/bulk-add', label: 'Bulk Add', icon: IconJobs },
      { to: '/job', label: 'Job Inspector', icon: IconEye },
      { to: '/queue-control', label: 'Queue Control', icon: IconQueues },
      { to: '/dlq-control', label: 'DLQ Control', icon: IconDlq },
      { to: '/webhooks', label: 'Webhooks', icon: IconLightning },
      { to: '/diagnostics', label: 'Diagnostics', icon: IconMetrics },
      { to: '/benchmark', label: 'Benchmark', icon: IconLightning },
    ],
  },
  {
    section: 'Management',
    items: [
      { to: '/database', label: 'Database', icon: IconDatabase },
      { to: '/mcp', label: 'MCP', icon: IconLightning },
      { to: '/usage', label: 'Usage', icon: IconUsage },
      { to: '/s3', label: 'S3 Backup', icon: IconS3 },
      { to: '/settings', label: 'Settings', icon: IconSettings },
    ],
  },
];

const AlertBreachBadge = memo(function AlertBreachBadge() {
  const count = useAlertRuntimeStore((s) => s.breaching.length);
  if (count === 0) return null;
  return (
    <span
      aria-hidden="true"
      className="ml-auto inline-flex min-w-4 items-center justify-center rounded-sm bg-danger/15 px-1 py-0.5 text-[0.714rem] font-bold leading-none text-danger tnum"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
});

const ThemeToggle = memo(function ThemeToggle() {
  const theme = useThemeStore((s) => s.theme);
  const toggle = useThemeStore((s) => s.toggle);
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      className="flex min-h-[28px] w-full items-center gap-2 border-t border-line px-3 py-1.5 text-[0.786rem] text-muted transition-colors hover:bg-surface hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
    >
      {dark ? <IconSun className="size-3.5" /> : <IconMoon className="size-3.5" />}
      {dark ? 'Light Mode' : 'Cyber Mode'}
    </button>
  );
});

const SidebarNav = memo(function SidebarNav({ open }: { open: boolean }) {
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (typeof active?.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest' });
    }
  }, [pathname, open]);

  return (
    <nav
      ref={navRef}
      aria-label="Primary"
      className="flex-1 overscroll-contain overflow-y-auto py-2"
    >
      {NAV.map((group) => (
        <div key={group.section ?? 'root'} className="mb-3">
          {group.section && (
            <div className="px-3 pb-1 pt-1 text-[0.714rem] font-semibold uppercase tracking-widest text-faint">
              {group.section}
            </div>
          )}
          <div className="flex flex-col">
            {group.items.map(({ to, label, icon: IconComp, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onMouseEnter={() => prefetchRoute(to)}
                onFocus={() => prefetchRoute(to)}
                className={({ isActive }) =>
                  cn(
                    'group relative flex min-h-[26px] items-center gap-2 border-l-2 px-3 py-1 text-xs transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                    isActive
                      ? 'border-cyan bg-surface-active font-semibold text-cyan'
                      : 'border-transparent text-muted hover:bg-surface hover:text-fg'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <IconComp
                      className={cn(
                        'size-3.5 shrink-0',
                        isActive ? 'text-cyan' : 'text-faint group-hover:text-muted'
                      )}
                    />
                    <span className="truncate">{label}</span>
                    {to === '/alerts' && <AlertBreachBadge />}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
});

export const Sidebar = memo(function Sidebar({
  open = false,
  blocked = false,
  onClose,
}: {
  open?: boolean;
  blocked?: boolean;
  onClose?: () => void;
}) {
  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
        />
      )}
      <div
        id="app-nav"
        role={open ? 'dialog' : 'complementary'}
        aria-modal={open || undefined}
        aria-label={open ? 'Navigation menu' : undefined}
        inert={blocked ? true : undefined}
        aria-hidden={blocked || undefined}
        className={cn(
          'flex w-52 shrink-0 flex-col border-r border-line bg-sidebar',
          'fixed inset-y-0 left-0 z-50 transition-[transform,visibility] lg:static lg:z-auto lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0 invisible lg:visible'
        )}
      >
        <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
          <div className="flex min-w-0 items-center gap-1.5 font-mono">
            <span className="text-xs font-bold text-accent" aria-hidden="true">
              (\(\
            </span>
            <span className="truncate text-xs font-bold tracking-tight text-accent">
              bunqueue top
            </span>
          </div>
        </div>

        <SidebarNav open={open} />

        <ConnectionBadge />
        <ThemeToggle />
        <SidebarFooter />
      </div>
    </>
  );
});
