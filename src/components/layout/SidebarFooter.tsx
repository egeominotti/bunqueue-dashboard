import { memo } from 'react';
import { Link } from 'react-router';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { CopyButton } from '@/components/ui/CopyButton';
import { IconSettings } from '@/components/ui/icons';
import { connectionHostLabel } from '@/lib/connectionLabel';
import { isDemo } from '@/lib/demo/isDemo';

const REPO_URL = 'https://github.com/egeominotti/bunqueue-dashboard';
const DOCS_URL = 'https://egeominotti.github.io/bunqueue-dashboard/docs/';
const INSTALL_CMD = 'bunx bunqueue-dashboard';

function DemoCta() {
  return (
    <div className="border-t border-line bg-bg/70 px-2.5 py-2">
      <div className="mb-1.5 flex items-center gap-0.5 rounded-sm border border-line bg-surface px-1.5 py-0.5">
        <code
          className="min-w-0 flex-1 truncate text-[0.643rem] tracking-tighter text-cyan"
          title={INSTALL_CMD}
        >
          {INSTALL_CMD}
        </code>
        <CopyButton value={INSTALL_CMD} />
      </div>
      <div className="flex items-center gap-1.5">
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="flex flex-1 items-center justify-center gap-1 rounded-sm border border-line-cyan bg-surface-active px-2 py-0.5 text-[0.714rem] font-semibold text-cyan transition-colors hover:bg-surface-2"
        >
          <span aria-hidden>★</span> Star
        </a>
        <a
          href={DOCS_URL}
          target="_blank"
          rel="noreferrer"
          className="flex flex-1 items-center justify-center rounded-sm border border-line bg-surface px-2 py-0.5 text-[0.714rem] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg"
        >
          Docs
        </a>
      </div>
    </div>
  );
}

/** Slim bottom-of-rail endpoint + settings strip (avoids duplicating ConnectionBadge's node name). */
export const SidebarFooter = memo(function SidebarFooter() {
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const profiles = useConnectionStore((s) => s.profiles);
  const host = connectionHostLabel(baseUrl);
  return (
    <>
      {isDemo() && <DemoCta />}
      <div className="flex items-center justify-between gap-2 border-t border-line bg-bg px-3 py-1.5">
        <span className="min-w-0 flex-1 truncate text-[0.714rem] text-faint" title={baseUrl}>
          {host}
        </span>
        <span className="sr-only">
          {profiles.length} configured node{profiles.length === 1 ? '' : 's'}
        </span>
        <Link
          to="/settings"
          aria-label="Settings"
          className="rounded-sm p-1 text-faint transition-colors hover:bg-surface-2 hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <IconSettings className="size-3.5" />
        </Link>
      </div>
    </>
  );
});
