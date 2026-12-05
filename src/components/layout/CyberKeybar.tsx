import { memo, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useGlobalModalStore } from '@/components/dashboard/stores/globalModalStore';
import { cn } from '@/lib/cn';
import { prefetchRoute } from '@/lib/routePrefetch';

export interface QuickViewTab {
  key: string;
  to: string;
  label: string;
  end?: boolean;
}

export const QUICK_VIEWS: readonly QuickViewTab[] = [
  { key: '1', to: '/', label: 'Overview', end: true },
  { key: '2', to: '/queues', label: 'Queues', end: true },
  { key: '3', to: '/workers', label: 'Workers' },
  { key: '4', to: '/cron', label: 'Crons' },
  { key: '5', to: '/dlq', label: 'DLQ' },
  { key: '6', to: '/logs', label: 'Activity' },
  { key: '7', to: '/workflows', label: 'Workflows', end: true },
  { key: '8', to: '/fleet', label: 'Nodes', end: true },
];

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    closest?: (selector: string) => unknown;
  };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable === true) return true;
  return typeof el.closest === 'function' && el.closest('[contenteditable="true"]') !== null;
}

/**
 * Horizontal `bunqueue top` indexed tab bar (`[1] Overview` … `[8] Nodes`)
 * with single-key `1`-`8` switching and `:` command-palette activation.
 */
export const CyberKeybar = memo(function CyberKeybar() {
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (useGlobalModalStore.getState().active !== null) return;
      if (isEditableElement(event.target)) return;

      if (event.key === ':') {
        event.preventDefault();
        window.dispatchEvent(new window.Event('command-palette:open'));
        return;
      }
      if (!event.shiftKey && event.key >= '1' && event.key <= '8') {
        const match = QUICK_VIEWS[Number(event.key) - 1];
        if (match) {
          event.preventDefault();
          void navigate(match.to);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  return (
    <nav
      aria-label="Quick views"
      className="flex items-center gap-1 overflow-x-auto border-b border-line bg-bg px-3 py-1 font-mono sm:px-5"
    >
      {QUICK_VIEWS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          onMouseEnter={() => prefetchRoute(tab.to)}
          onFocus={() => prefetchRoute(tab.to)}
          className={({ isActive }) =>
            cn(
              'inline-flex min-h-[26px] shrink-0 items-center gap-1 rounded-sm border px-2 py-0.5 text-[0.786rem] transition-colors sm:text-xs',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              isActive
                ? 'border-line-cyan bg-surface-active font-bold text-cyan'
                : 'border-transparent text-faint hover:text-fg'
            )
          }
        >
          <span aria-hidden="true">[{tab.key}]</span>
          <span>{tab.label}</span>
        </NavLink>
      ))}
    </nav>
  );
});
