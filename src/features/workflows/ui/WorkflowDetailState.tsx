import { useEffect, useState } from 'react';
import { OfflineBanner } from '@/components/ui/feedback';
import { formatDuration } from '@/lib/format';

export interface WorkflowClock {
  now(): number;
  subscribe(update: () => void): () => void;
}

export const systemWorkflowClock: WorkflowClock = {
  now: Date.now,
  subscribe: (update) => {
    const hidden = () => globalThis.document?.hidden ?? false;
    let timer: number | null = null;
    const start = () => {
      if (timer === null) timer = window.setInterval(update, 1_000);
    };
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    if (!hidden()) start();
    const onVisibility = () => {
      if (hidden()) stop();
      else {
        update();
        start();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  },
};

export function LiveWorkflowDuration({
  since,
  clock = systemWorkflowClock,
}: {
  since: number;
  clock?: WorkflowClock;
}) {
  const now = useWorkflowNow(clock);
  return <>{formatDuration(Math.max(0, now - since))}</>;
}

/** One ticking value per surface; callers can reuse it for every visible row. */
export function useWorkflowNow(clock: WorkflowClock = systemWorkflowClock, enabled = true): number {
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(clock.now());
    return clock.subscribe(() => setNow(clock.now()));
  }, [clock, enabled]);
  return now;
}

export function WorkflowDetailStaleBanner({
  error,
  onRetry,
}: {
  error: Error | null;
  onRetry: () => void | Promise<void>;
}) {
  if (!error) return null;
  return (
    <OfflineBanner
      message="Execution refresh failed; showing the last persisted snapshot."
      onRetry={onRetry}
    />
  );
}

export async function refreshWorkflowViews(
  refreshDetail: () => Promise<void>,
  refreshList?: () => void | Promise<void>
): Promise<void> {
  await Promise.all([refreshDetail(), refreshList?.()]);
}
