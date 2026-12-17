import { memo } from 'react';
import { useLocation } from 'react-router';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { useDisplayStore } from '@/components/dashboard/stores/displayStore';
import { connectionHostLabel } from '@/lib/connectionLabel';
import { displayTimeZoneLabel } from '@/lib/displayTimeZone';

/**
 * Slim bottom terminal status bar mirroring `bunqueue top`'s footer strip.
 */
export const StatusFooter = memo(function StatusFooter() {
  const { pathname } = useLocation();
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const refreshMs = useConnectionStore((s) => s.refreshMs);
  const profiles = useConnectionStore((s) => s.profiles);
  const activeProfileId = useConnectionStore((s) => s.activeProfileId);

  const timeZone = useDisplayStore((s) => s.timeZone);
  const profile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const host = connectionHostLabel(baseUrl);

  return (
    <footer className="hidden shrink-0 items-center justify-between gap-4 border-t border-line bg-surface px-4 py-1 font-mono text-[0.786rem] text-faint sm:flex sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate font-bold text-cyan">{profile?.name ?? 'bunqueue'}</span>
        <span aria-hidden="true" className="text-line-strong">
          │
        </span>
        <span className="truncate text-muted" title={baseUrl}>
          {host}
        </span>
        <span aria-hidden="true" className="hidden text-line-strong md:inline">
          │
        </span>
        <span className="hidden tnum md:inline">{refreshMs}ms</span>
        <span aria-hidden="true" className="hidden text-line-strong lg:inline">
          │
        </span>
        <span className="hidden truncate lg:inline">{pathname}</span>
        <span aria-hidden="true" className="hidden text-line-strong lg:inline">
          │
        </span>
        <span
          className="hidden lg:inline"
          title="Timestamps use this clock (Settings › Appearance)"
        >
          {displayTimeZoneLabel(timeZone)}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden xl:inline">1-8 views</span>
        <span className="hidden lg:inline">/ filter</span>
        <span className="hidden lg:inline">r refresh</span>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new window.Event('command-palette:open'))}
          className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded-sm px-1.5 text-muted transition-colors hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          :cmd
        </button>
      </div>
    </footer>
  );
});
