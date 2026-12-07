import { useEffect, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import {
  SAFE_DEFAULT_BASE_URL,
  safeTarget,
  safeToken,
} from '@/components/dashboard/stores/connectionTarget';
import { activityPayload, RollingRateCounter, statusFromEvent } from './rollingRate';
import {
  frameIndicatesConnected,
  SseConnectError,
  type SseFrame,
  shouldDiscardLastEventId,
  streamEvents,
} from './sse';
import type { ActivityEvent } from './types';
import { eventQueuePathSegment } from './upstreamPaths';

export interface ActivityCounters {
  total: number;
  completed: number;
  failed: number;
  waiting: number;
  active: number;
}

const EMPTY: ActivityCounters = { total: 0, completed: 0, failed: 0, waiting: 0, active: 0 };
export const MAX_EVENTS = 250; // Newest events kept; the Logs screens search these.

interface ActivitySnapshot {
  sessionVersion: number;
  events: ActivityEvent[];
  counters: ActivityCounters;
  throughput: number;
  connected: boolean;
  error: Error | null;
}

const EMPTY_EVENTS: ActivityEvent[] = [];

function emptySnapshot(sessionVersion: number): ActivitySnapshot {
  return {
    sessionVersion,
    events: EMPTY_EVENTS,
    counters: EMPTY,
    throughput: 0,
    connected: false,
    error: null,
  };
}

/**
 * Monotonic clock for the throughput window. Date.now() can step BACKWARDS
 * (NTP correction, resume from sleep, manual clock change); with a one-sided
 * `now - ts < 5000` prune every pre-step stamp then compares negative, so the
 * window stops pruning, `stamps` grows unbounded and the rate stays inflated.
 */
const monoNow = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Subscribe to the server's SSE activity stream and keep a bounded ring buffer
 * of recent job events plus cumulative counters and a rolling throughput.
 * Reconnects automatically when the connection target changes.
 */
export function useActivityStream(queue?: string) {
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const token = useConnectionStore((s) => s.token);
  const targetKey = JSON.stringify([baseUrl, token, queue ?? null]);

  const [session, setSession] = useState({ key: targetKey, version: 1 });
  const sessionVersion = session.key === targetKey ? session.version : session.version + 1;
  if (session.key !== targetKey) {
    setSession({ key: targetKey, version: sessionVersion });
  }
  const [snapshot, setSnapshot] = useState<ActivitySnapshot>(() => emptySnapshot(sessionVersion));
  // Each effect has a generation because custom fetch/streams may ignore abort.
  const streamGeneration = useRef(0);

  useEffect(() => {
    const ctrl = new AbortController();
    const generation = ++streamGeneration.current;
    const rateCounter = new RollingRateCounter(5000, 100);
    let seq = 0;
    let cancelled = false;
    let isConnected = false;
    let pendingEvents: ActivityEvent[] = [];
    let pendingCounters: ActivityCounters = { ...EMPTY };
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    let rateTimer: ReturnType<typeof setInterval> | null = null;
    let lastEventId: string | undefined;
    const pinnedTarget = safeTarget(baseUrl, SAFE_DEFAULT_BASE_URL);
    const pinnedToken = safeToken(token);
    const pinnedHeaders: Record<string, string> = pinnedToken
      ? { Authorization: `Bearer ${pinnedToken}` }
      : {};
    const isCurrent = () => !cancelled && streamGeneration.current === generation;
    const hidden = () => globalThis.document?.hidden ?? false;

    const update = (fn: (base: ActivitySnapshot) => ActivitySnapshot) => {
      setSnapshot((prev) => {
        if (!isCurrent()) return prev;
        const base = prev.sessionVersion === sessionVersion ? prev : emptySnapshot(sessionVersion);
        const next = fn(base);
        return next === base && prev === base ? prev : next;
      });
    };

    const flush = () => {
      flushTimer = null;
      if (!isCurrent()) return;
      const batch = pendingEvents.length
        ? (pendingEvents.length > MAX_EVENTS ? pendingEvents.slice(-MAX_EVENTS) : pendingEvents)
            .slice()
            .reverse()
        : null;
      const pc = pendingCounters.total ? pendingCounters : null;
      if (batch) pendingEvents = [];
      if (pc) pendingCounters = { ...EMPTY };
      if (!batch && !pc) return;
      update((base) => ({
        ...base,
        events: batch ? [...batch, ...base.events].slice(0, MAX_EVENTS) : base.events,
        counters: pc
          ? {
              total: base.counters.total + pc.total,
              completed: base.counters.completed + pc.completed,
              failed: base.counters.failed + pc.failed,
              waiting: base.counters.waiting + pc.waiting,
              active: base.counters.active + pc.active,
            }
          : base.counters,
      }));
    };

    const scheduleFlush = () => {
      if (flushTimer !== null || hidden()) return;
      flushTimer = setTimeout(flush, 150);
    };

    const stopRateTimer = () => {
      if (rateTimer !== null) {
        clearInterval(rateTimer);
        rateTimer = null;
      }
    };

    const ensureRateTimer = () => {
      if (rateTimer !== null || hidden()) return;
      rateTimer = setInterval(() => {
        if (!isCurrent()) return;
        const nextRate = rateCounter.rate(monoNow());
        update((base) => (base.throughput === nextRate ? base : { ...base, throughput: nextRate }));
        if (!rateCounter.isActive()) stopRateTimer();
      }, 1000);
    };

    const delay = (ms: number) =>
      new Promise<void>((resolve) => {
        const onAbort = () => {
          clearTimeout(t);
          resolve();
        };
        const t = setTimeout(() => {
          ctrl.signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        ctrl.signal.addEventListener('abort', onAbort, { once: true });
      });

    const onFrame = (frame: SseFrame) => {
      if (!isCurrent()) return;
      if (frame.id !== undefined) lastEventId = frame.id || undefined;
      if (frameIndicatesConnected(frame) && !isConnected) {
        isConnected = true;
        update((base) => ({ ...base, connected: true, error: null }));
      }
      if (!frame.event.startsWith('job:')) return;
      const d = activityPayload(frame.data);
      const status = statusFromEvent(frame.event);
      const ev: ActivityEvent = {
        seq: ++seq,
        event: frame.event,
        queue: d.queue,
        jobId: d.jobId,
        name: d.name,
        status,
        timestamp: d.timestamp,
        error: d.error,
        progress: d.progress,
      };
      pendingEvents.push(ev);
      if (pendingEvents.length >= MAX_EVENTS * 2) pendingEvents = pendingEvents.slice(-MAX_EVENTS);
      const pc = pendingCounters;
      pc.total += 1;
      if (status === 'completed') pc.completed += 1;
      else if (status === 'failed') pc.failed += 1;
      else if (status === 'waiting') pc.waiting += 1;
      else if (status === 'active' && frame.event !== 'job:progress') pc.active += 1;
      rateCounter.record(monoNow());
      scheduleFlush();
      ensureRateTimer();
    };

    const onVisibility = () => {
      if (!isCurrent()) return;
      if (hidden()) {
        if (flushTimer !== null) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        stopRateTimer();
        return;
      }
      if (pendingEvents.length || pendingCounters.total) flush();
      if (rateCounter.isActive()) {
        const nextRate = rateCounter.rate(monoNow());
        update((base) => (base.throughput === nextRate ? base : { ...base, throughput: nextRate }));
        if (rateCounter.isActive()) ensureRateTimer();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    const RECONNECT_MS = 2000;
    const MAX_BACKOFF = 8; // × RECONNECT_MS
    const run = async () => {
      let streamUrl: string;
      try {
        streamUrl =
          pinnedTarget + (queue ? `/events/queues/${eventQueuePathSegment(queue)}` : '/events');
      } catch (e) {
        const failure = e instanceof Error ? e : new Error(String(e));
        if (isCurrent()) {
          update((base) => ({ ...base, connected: false, error: failure }));
        }
        return;
      }
      let attempts = 0;
      while (!cancelled) {
        let failure: Error | null = null;
        const replayId = lastEventId;
        let deliveredFrame = false;
        try {
          await streamEvents(
            streamUrl,
            (frame) => {
              deliveredFrame = true;
              onFrame(frame);
            },
            ctrl.signal,
            undefined,
            replayId,
            { headers: pinnedHeaders, target: pinnedTarget }
          );
        } catch (e) {
          failure = e instanceof Error ? e : new Error(String(e));
        }
        if (
          replayId &&
          !deliveredFrame &&
          lastEventId === replayId &&
          shouldDiscardLastEventId(failure)
        ) {
          lastEventId = undefined;
        }
        if (!isCurrent()) break;
        isConnected = false;
        update((base) => ({ ...base, connected: false, error: failure }));
        // Stop spinning on auth rejection; AuthGate unlocks by updating token (new effect).
        if (failure instanceof SseConnectError && failure.status === 401) break;
        attempts = failure ? Math.min((deliveredFrame ? 0 : attempts) + 1, MAX_BACKOFF) : 0;
        await delay(RECONNECT_MS * Math.max(1, attempts));
      }
    };
    run();

    return () => {
      cancelled = true;
      if (streamGeneration.current === generation) streamGeneration.current += 1;
      ctrl.abort();
      if (flushTimer !== null) clearTimeout(flushTimer);
      stopRateTimer();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [queue, baseUrl, token, sessionVersion]);

  const visible =
    snapshot.sessionVersion === sessionVersion ? snapshot : emptySnapshot(sessionVersion);
  return {
    events: visible.events,
    counters: visible.counters,
    throughput: visible.throughput,
    connected: visible.connected,
    error: visible.error,
  };
}
