import { cn } from '@/lib/cn';

// Crisp unboxed terminal state markers matching `bunqueue top` (`RUNNING` / `PAUSED`).
// Explicit `light:` overrides preserve WCAG AA contrast on white surfaces.
const STYLES: Record<string, string> = {
  completed: 'text-success',
  active: 'text-blue-400 light:text-blue-700 bg-blue-500/10 px-1.5 py-0.5 rounded-sm',
  failed: 'text-danger bg-red-500/10 px-1.5 py-0.5 rounded-sm',
  waiting: 'text-cyan',
  prioritized: 'text-violet-400 light:text-violet-700',
  delayed: 'text-warning',
  paused: 'text-orange-400 light:text-orange-700',
  limited: 'text-warning',
  maxed: 'text-blue-400 light:text-blue-700',
  'waiting-children': 'text-cyan-400 light:text-cyan-700',
  stalled: 'text-orange-400 light:text-orange-700',
  running: 'text-blue-400 light:text-blue-700',
  compensating: 'text-violet-400 light:text-violet-700',
  'compensation-stuck': 'text-danger bg-red-500/10 px-1.5 py-0.5 rounded-sm',
  compensated: 'text-success',
  'compensation-failed': 'text-danger bg-red-500/10 px-1.5 py-0.5 rounded-sm',
  'compensation-skipped': 'text-warning',
  enqueued: 'text-cyan',
  started: 'text-blue-400 light:text-blue-700',
  finished: 'text-success',
  retry: 'text-warning',
  cancelled: 'text-zinc-400 light:text-zinc-600',
  default: 'text-zinc-400 light:text-zinc-600',
};

export function StatusBadge({ status }: { status: string }) {
  const key = (status || '').toLowerCase();
  const cls = Object.hasOwn(STYLES, key) ? STYLES[key] : STYLES.default;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[0.786rem] font-semibold uppercase tracking-wide',
        cls
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {status || 'unknown'}
    </span>
  );
}

/** Crisp terminal status indicator (`● LIVE` / `● PAUSED`) with zero pill bloat. */
export function StatusDot({
  label,
  tone = 'green',
}: {
  label: string;
  tone?: 'green' | 'amber' | 'red' | 'zinc';
}) {
  const cls =
    tone === 'green'
      ? 'text-success'
      : tone === 'amber'
        ? 'text-warning'
        : tone === 'red'
          ? 'text-danger'
          : 'text-muted';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[0.786rem] font-bold uppercase tracking-wider',
        cls
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  );
}
