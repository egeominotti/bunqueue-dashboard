import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { SafeLink } from './SafeLink';

export function Spinner({
  className,
  decorative = false,
}: {
  className?: string;
  decorative?: boolean;
}) {
  const spinnerClassName = cn(
    'inline-block size-3.5 animate-spin rounded-full border-2 border-cyan border-t-transparent',
    className
  );
  if (decorative) {
    return <span className={spinnerClassName} aria-hidden="true" />;
  }
  return <span className={spinnerClassName} role="status" aria-label="Loading" />;
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="flex items-center justify-center gap-2.5 rounded-xl border border-line bg-surface py-12 text-xs text-muted"
    >
      <Spinner decorative />
      {label}
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse motion-reduce:animate-none rounded-sm bg-surface-2', className)}
    />
  );
}

export function PageSkeleton({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="space-y-4 py-1">
      <span className="sr-only">{label}</span>
      <div className="space-y-1.5 border-b border-line pb-3" aria-hidden="true">
        <SkeletonBlock className="h-5 w-40" />
        <SkeletonBlock className="h-3 w-64 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-hidden="true">
        <SkeletonBlock className="h-16 rounded-lg border border-line" />
        <SkeletonBlock className="h-16 rounded-lg border border-line" />
        <SkeletonBlock className="h-16 rounded-lg border border-line" />
        <SkeletonBlock className="h-16 rounded-lg border border-line" />
      </div>
      <SkeletonBlock className="h-52 w-full rounded-xl border border-line" />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-surface/50 py-12 text-center">
      {icon && <div className="text-faint [&>svg]:size-7">{icon}</div>}
      <div className="text-xs font-semibold text-fg">{title}</div>
      {hint && <div className="max-w-sm text-[0.786rem] text-faint">{hint}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function OfflineBanner({
  onRetry,
  message = 'Could not refresh bunqueue data — the view may be unavailable or stale.',
}: {
  onRetry?: () => void;
  message?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="mb-3 flex flex-wrap items-center gap-2.5 rounded-lg border border-warning/40 bg-warning/10 px-3 py-1.5 text-xs"
    >
      <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
      <span className="text-warning">{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-auto shrink-0 rounded-sm border border-warning/45 bg-bg px-2 py-0.5 text-[0.786rem] font-semibold text-warning hover:border-warning focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Retry
        </button>
      )}
    </div>
  );
}

/** Gateway errors and network failures mean the upstream server is down or unreachable. */
export function isUnreachableError(error: Error): boolean {
  return /^HTTP 50[234]$|Failed to fetch|NetworkError|Load failed|ECONNREFUSED|bunqueue unreachable at/i.test(
    error.message
  );
}

const HELP_LINK =
  'whitespace-nowrap rounded-sm font-semibold text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const unreachable = isUnreachableError(error);
  return (
    <div
      role="alert"
      aria-atomic="true"
      className="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-danger/40 bg-danger/10 py-12 text-center"
    >
      <div className="text-xs font-bold uppercase tracking-wider text-danger">
        {unreachable ? "Can't reach Bunqueue" : 'Something went wrong'}
      </div>
      <div className="max-w-md text-xs text-muted">{error.message}</div>
      {unreachable && (
        <p className="max-w-md text-xs text-muted">
          The Bunqueue server is not reachable. Start it from{' '}
          <SafeLink to="/server" className={HELP_LINK}>
            Control › Server
          </SafeLink>
          , or check its address in{' '}
          <SafeLink to="/settings" className={HELP_LINK}>
            Settings
          </SafeLink>
          .
        </p>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 rounded-md border border-line-strong bg-surface px-3 py-1 text-xs font-medium text-fg hover:border-line-cyan hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Retry
        </button>
      )}
    </div>
  );
}
