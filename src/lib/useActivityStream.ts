import { useEffect, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import {
  SAFE_DEFAULT_BASE_URL,
  safeTarget,
  safeToken,
} from '@/components/dashboard/stores/connectionTarget';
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
const MAX_EVENTS = 250;

/**
 * Monotonic clock for the throughput window. Date.now() can step BACKWARDS
 * (NTP correction, resume from sleep, manual clock change); with a one-sided
 * `now - ts < 5000` prune every pre-step stamp then compares negative, so the
 * window stops pruning, `stamps` grows unbounded and the rate stays inflated.
 */
const monoNow = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown, maxChars: number): string | undefined {
  return typeof value === 'string' && value.length <= maxChars ? value : undefined;
}

function optionalFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function validTimestamp(value: unknown, fallback: number): number {
  const timestamp = optionalFiniteNumber(value);
  if (timestamp !== undefined && Math.abs(timestamp) <= 8.64e15) return timestamp;
  return Number.isFinite(fallback) && Math.abs(fallback) <= 8.64e15 ? fallback : 0;
}

/** Normalize the untrusted JSON carried by a job SSE frame. */
function activityPayload(data: unknown): {
  queue?: string;
  jobId?: string;
  name?: string;
  timestamp: number;
  error?: string;
  progress?: number;
} {
  const record = isRecord(data) ? data : {};
  const wallNow = Date.now();
  return {
    queue: optionalString(record.queue, 256),
    jobId: optionalString(record.jobId, 1024),
    name: optionalString(record.name, 512),
    timestamp: validTimestamp(record.timestamp, wallNow),
    error: optionalString(record.error, 4096),
    progress: optionalFiniteNumber(record.progress),
  };
}

function statusFromEvent(event: string): string {
  const suffix = event.includes(':') ? event.split(':')[1] : event;
  switch (suffix) {
    case 'pushed':
    case 'added':
      return 'waiting';
    case 'pulled':
    case 'progress': // colours the row as running; not counted as a new activation
      return 'active';
    default:
      return suffix;
  }
}

/**
 * Subscribe to the server's SSE activity stream and keep a bounded ring buffer
 * of recent job events plus cumulative counters and a rolling throughput.
 * Reconnects automatically when the connection target changes.
 */
export function useActivityStream(queue?: string) {
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const token = useConnectionStore((s) => s.token);

  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [counters, setCounters] = useState<ActivityCounters>(EMPTY);
  const [throughput, setThroughput] = useState(0);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const stamps = useRef<number[]>([]);
  // Each effect has a generation because custom fetch/streams may ignore abort.
  const streamGeneration = useRef(0);
  const targetKey = JSON.stringify([baseUrl, token, queue ?? null]);
  // A passive effect resets the stored stream state below, but it runs after
  // render. Gate the entire public snapshot too so a target switch cannot paint
  // one frame of server/queue A's data or Live status under selection B.
  const publishedTarget = useRef(targetKey);
  const targetMatches = publishedTarget.current === targetKey;
  const visibleEvents = targetMatches ? events : [];
  const visibleCounters = targetMatches ? counters : EMPTY;
  const visibleThroughput = targetMatches ? throughput : 0;
  const visibleConnected = targetMatches ? connected : false;
  const visibleError = targetMatches ? error : null;

  useEffect(() => {
    const ctrl = new AbortController();
    const generation = ++streamGeneration.current;
    let seq = 0;
    let cancelled = false;
    let isConnected = false;
    // Buffers are generation-local; obsolete callbacks cannot publish into the replacement stream.
    let pendingEvents: ActivityEvent[] = [];
    let pendingCounters: ActivityCounters = { ...EMPTY };
    // Retain replay ids across reconnects, but never across queue/origin/token generations.
    let lastEventId: string | undefined;
    const pinnedTarget = safeTarget(baseUrl, SAFE_DEFAULT_BASE_URL);
    const pinnedToken = safeToken(token);
    const pinnedHeaders: Record<string, string> = pinnedToken
      ? { Authorization: `Bearer ${pinnedToken}` }
      : {};
    const isCurrent = () => !cancelled && streamGeneration.current === generation;

    publishedTarget.current = targetKey;
    setEvents([]);
    setCounters(EMPTY);
    setThroughput(0);
    setConnected(false);
    setError(null);
    stamps.current = [];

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
        setConnected((previous) => (isCurrent() ? true : previous));
        setError((previous) => (isCurrent() ? null : previous));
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
      stamps.current.push(monoNow());
    };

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
          setConnected((previous) => (isCurrent() ? false : previous));
          setError((previous) => (isCurrent() ? failure : previous));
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
        setConnected((previous) => (isCurrent() ? false : previous));
        setError((previous) => (isCurrent() ? failure : previous));
        // Stop spinning on auth rejection; AuthGate unlocks by updating token (new effect).
        if (failure instanceof SseConnectError && failure.status === 401) break;
        attempts = failure ? Math.min((deliveredFrame ? 0 : attempts) + 1, MAX_BACKOFF) : 0;
        await delay(RECONNECT_MS * Math.max(1, attempts));
      }
    };
    run();

    const flushTimer = setInterval(() => {
      if (!isCurrent()) return;
      if (pendingEvents.length) {
        const batch =
          pendingEvents.length > MAX_EVENTS ? pendingEvents.slice(-MAX_EVENTS) : pendingEvents;
        pendingEvents = [];
        batch.reverse();
        setEvents((prev) => (isCurrent() ? [...batch, ...prev].slice(0, MAX_EVENTS) : prev));
      }
      const pc = pendingCounters;
      if (pc.total) {
        pendingCounters = { ...EMPTY };
        setCounters((prev) =>
          isCurrent()
            ? {
                total: prev.total + pc.total,
                completed: prev.completed + pc.completed,
                failed: prev.failed + pc.failed,
                waiting: prev.waiting + pc.waiting,
                active: prev.active + pc.active,
              }
            : prev
        );
      }
    }, 150);

    return () => {
      cancelled = true;
      if (streamGeneration.current === generation) streamGeneration.current += 1;
      ctrl.abort();
      clearInterval(flushTimer);
    };
  }, [queue, baseUrl, token, targetKey]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (stamps.current.length === 0) return;
      const now = monoNow();
      stamps.current = stamps.current.filter((ts) => ts <= now && now - ts < 5000);
      setThroughput(stamps.current.length / 5);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return {
    events: visibleEvents,
    counters: visibleCounters,
    throughput: visibleThroughput,
    connected: visibleConnected,
    error: visibleError,
  };
}
