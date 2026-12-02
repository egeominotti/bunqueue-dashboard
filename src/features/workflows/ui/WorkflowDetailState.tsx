import { useEffect, useState } from 'react';
import { OfflineBanner } from '@/components/ui/feedback';
import { formatDuration } from '@/lib/format';

export interface WorkflowClock {
  now(): number;
  subscribe(update: () => void): () => void;
}

const clockListeners = new Set<() => void>();
let clockTimer: number | null = null;
let visibilityBound = false;

const isHidden = () => globalThis.document?.hidden ?? false;

function notifyClockListeners() {
  for (const listener of clockListeners) listener();
}

function startClockTimer() {
  if (clockTimer === null) clockTimer = window.setInterval(notifyClockListeners, 1_000);
}

function stopClockTimer() {
  if (clockTimer !== null) {
    window.clearInterval(clockTimer);
    clockTimer = null;
  }
}

function onClockVisibility() {
  if (isHidden()) stopClockTimer();
  else {
    notifyClockListeners();
    startClockTimer();
  }
}

export const systemWorkflowClock: WorkflowClock = {
  now: Date.now,
  subscribe: (update) => {
    clockListeners.add(update);
    if (clockListeners.size === 1) {
      if (!isHidden()) startClockTimer();
      if (typeof document !== 'undefined' && !visibilityBound) {
        document.addEventListener('visibilitychange', onClockVisibility);
        visibilityBound = true;
      }
    }
    return () => {
      clockListeners.delete(update);
      if (clockListeners.size === 0) {
        stopClockTimer();
        if (typeof document !== 'undefined' && visibilityBound) {
          document.removeEventListener('visibilitychange', onClockVisibility);
          visibilityBound = false;
        }
      }
    };
  },
};

export function createMultiplexedWorkflowClock(source: WorkflowClock): WorkflowClock {
  if (source === systemWorkflowClock) return systemWorkflowClock;
  const listeners = new Set<() => void>();
  let release: (() => void) | null = null;
  return {
    now: () => source.now(),
    subscribe: (update) => {
      listeners.add(update);
      if (listeners.size === 1) {
        release = source.subscribe(() => {
          for (const listener of listeners) listener();
        });
      }
      return () => {
        listeners.delete(update);
        if (listeners.size === 0) {
          release?.();
          release = null;
        }
      };
    },
  };
}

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
  const [state, setState] = useState(() => ({ clock, value: clock.now() }));
  useEffect(() => {
    if (!enabled) return;
    return clock.subscribe(() => setState({ clock, value: clock.now() }));
  }, [clock, enabled]);
  return state.clock === clock ? state.value : clock.now();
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
