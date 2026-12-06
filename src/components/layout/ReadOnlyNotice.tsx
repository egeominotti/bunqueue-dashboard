import { memo } from 'react';
import { useReadOnlyDashboard } from '@/lib/governance';

/** Full-width strip under the keybar: the mode is visible on every page. */
export const ReadOnlyBanner = memo(function ReadOnlyBanner() {
  if (!useReadOnlyDashboard()) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-warning/40 bg-warning/10 px-4 py-1.5 text-xs sm:px-5"
    >
      <span className="font-mono font-bold uppercase tracking-wider text-warning">Read-only</span>
      <span className="text-muted">
        You can browse everything. Changes are blocked by the dashboard server; ask an administrator
        to make them.
      </span>
    </div>
  );
});

/** Compact topbar marker next to the theme chip. */
export const ReadOnlyChip = memo(function ReadOnlyChip() {
  if (!useReadOnlyDashboard()) return null;
  return (
    <span
      title="Read-only mode: changes are blocked by the dashboard server"
      className="rounded-sm border border-warning/50 px-1.5 py-0.5 font-mono text-[0.714rem] font-bold uppercase tracking-wider text-warning"
    >
      read-only
    </span>
  );
});
