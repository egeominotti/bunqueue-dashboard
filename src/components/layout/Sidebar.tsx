import { memo, useEffect, useId, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useAlertRuntimeStore } from '@/components/dashboard/stores/alertRuntimeStore';
import { IconChevronRight } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { prefetchRoute } from '@/lib/routePrefetch';
import { ConnectionBadge } from './ConnectionBadge';
import { locateInNav, NAV, type NavEntry, type NavItem } from './navigation';
import { SidebarFooter } from './SidebarFooter';
import { ThemeSwitcher } from './ThemeSwitcher';

const AlertBreachBadge = memo(function AlertBreachBadge() {
  const count = useAlertRuntimeStore((s) => s.breaching.length);
  if (count === 0) return null;
  return (
    <span
      aria-hidden="true"
      className="ml-auto inline-flex min-w-4 items-center justify-center rounded-sm bg-danger/15 px-1 py-0.5 text-2xs font-bold leading-none text-danger tnum"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
});

function NavRow({ item, nested, inside }: { item: NavItem; nested?: boolean; inside?: boolean }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onMouseEnter={() => prefetchRoute(item.to)}
      onFocus={() => prefetchRoute(item.to)}
      className={({ isActive }) =>
        cn(
          'group flex min-h-10 min-w-0 flex-1 items-center gap-2.5 border-l-2 pr-2 transition-colors lg:min-h-8',
          'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
          nested ? 'pl-[2.375rem] text-xs' : 'pl-3 text-sm',
          isActive
            ? 'border-cyan bg-surface-active font-semibold text-cyan'
            : cn(
                'border-transparent hover:bg-surface hover:text-fg',
                inside ? 'font-semibold text-fg' : 'text-muted'
              )
        )
      }
    >
      {!nested && <Icon className="size-4 shrink-0" />}
      <span className="truncate">{item.label}</span>
      {item.to === '/alerts' && <AlertBreachBadge />}
    </NavLink>
  );
}

/** A main entry. Its related pages show while one of them is open, or on request. */
function NavSection({ entry, current }: { entry: NavEntry; current: boolean }) {
  const [choice, setChoice] = useState<boolean | null>(null);
  const listId = useId();
  if (!entry.pages) return <NavRow item={entry} inside={current} />;
  const expanded = choice ?? current;
  return (
    <>
      <div className="flex">
        <NavRow item={entry} inside={current} />
        <button
          type="button"
          aria-label={`${entry.label} pages`}
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          onClick={() => setChoice(!expanded)}
          className="flex w-10 shrink-0 items-center justify-center text-faint transition-colors hover:bg-surface hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent lg:w-8"
        >
          <IconChevronRight
            className={cn('size-3.5 transition-transform', expanded && 'rotate-90')}
          />
        </button>
      </div>
      {expanded && (
        <ul id={listId} className="mb-1">
          {entry.pages.map((page) => (
            <li key={page.to} className="flex">
              <NavRow item={page} nested />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const SidebarNav = memo(function SidebarNav({ open }: { open: boolean }) {
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const section = locateInNav(pathname)?.entry.to;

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
      <ul>
        {NAV.map((entry) => (
          <li key={entry.to}>
            <NavSection entry={entry} current={entry.to === section} />
          </li>
        ))}
      </ul>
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
          'flex w-64 shrink-0 flex-col border-r border-line bg-sidebar',
          'fixed inset-y-0 left-0 z-50 transition-[transform,visibility] lg:static lg:z-auto lg:w-56 lg:translate-x-0',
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
        <ThemeSwitcher />
        <SidebarFooter />
      </div>
    </>
  );
});
