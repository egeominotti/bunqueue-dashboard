import { useEffect, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import {
  SAFE_DEFAULT_BASE_URL,
  safeTarget,
  safeToken,
} from '@/components/dashboard/stores/connectionTarget';
import { call } from './bq/transport';
import type { OverviewResponse, StatsResponse } from './types';
import { createPollGate } from './usePolledData';

export interface ThroughputSeries {
  push: number[];
  complete: number[];
  fail: number[];
  /** Total non-terminal depth over time, including priority and flow-blocked jobs. */
  depth: number[];
}

/**
 * Samples the server's per-second throughput AND complete queue depth once a
 * second into a rolling window. v2.9.3's `/dashboard` omits prioritized and
 * waiting-children counts, so the same tick also reads authoritative `/stats`.
 */
type Overview = OverviewResponse;

export interface ThroughputData extends ThroughputSeries {
  /** Latest full /dashboard overview, so a consuming page needn't poll it too. */
  latest: Overview | null;
  /**
   * Last sampling failure (request error OR malformed /dashboard body), cleared
   * by the next good sample. Without it a dead sampler is indistinguishable
   * from a genuinely idle server: the page would render zeros as live data.
   */
  error: Error | null;
}

/** Sampling period of the poller below — the time base of every series index. */
const SAMPLE_MS = 1000;

const EMPTY_SERIES: ThroughputSeries = { push: [], complete: [], fail: [], depth: [] };

/** Monotonic clock: gap detection must survive an NTP/manual wall-clock step. */
const monoNow = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Connection identity for the retarget check. Separated by an escaped NUL — a
 * byte that appears in neither a URL nor a token, so two distinct connections
 * can never collide. Written as an escape, never as a literal NUL byte: that
 * makes git classify this source file as binary and its diff unreviewable.
 */
const connectionKey = (baseUrl: string, token: string): string => `${baseUrl}\u0000${token}`;

export function useThroughputSeries(windowSize = 60): ThroughputData {
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const token = useConnectionStore((s) => s.token);
  const key = connectionKey(baseUrl, token);

  const [session, setSession] = useState({ key, version: 1 });
  const sessionVersion = session.key === key ? session.version : session.version + 1;
  if (session.key !== key) {
    setSession({ key, version: sessionVersion });
  }
  const [snapshot, setSnapshot] = useState<{
    version: number;
    series: ThroughputSeries;
    latest: Overview | null;
    error: Error | null;
  }>({ version: sessionVersion, series: EMPTY_SERIES, latest: null, error: null });
  const generation = useRef(0);
  const lastSampleAt = useRef(0);

  useEffect(() => {
    const myGeneration = ++generation.current;
    const controller = new AbortController();
    // Effect-local: an old request's finally block must never unlock the next
    // connection generation and let that generation overlap its own request.
    let inFlight = false;
    lastSampleAt.current = 0;
    let authPaused = false;
    let lastErrKey: string | null = null;
    const pinnedBaseUrl = safeTarget(baseUrl, SAFE_DEFAULT_BASE_URL);
    const pinnedToken = safeToken(token);
    const pinnedHeaders: Record<string, string> = pinnedToken
      ? { Authorization: `Bearer ${pinnedToken}` }
      : {};
    const hidden = () => globalThis.document?.hidden ?? false;
    const gate = createPollGate(hidden);
    const tick = async () => {
      if (inFlight || authPaused) return;
      if (!gate()) return;
      inFlight = true;
      const tickAt = monoNow();
      try {
        const [o, fullStats] = await Promise.all([
          call<OverviewResponse>(pinnedBaseUrl, '/dashboard', pinnedHeaders, {
            signal: controller.signal,
          }),
          call<StatsResponse>(pinnedBaseUrl, '/stats', pinnedHeaders, {
            signal: controller.signal,
          }),
        ]);
        // Cleanup aborts the transport, while the generation check remains the
        // correctness backstop for fetch mocks/servers that still resolve after
        // abort. A response issued for server A can never publish into server B.
        if (controller.signal.aborted || generation.current !== myGeneration) return;
        // Read EVERY field before publishing anything: bq.call() validates only
        // `ok`, so a 200 with a drifted/foreign body would otherwise commit
        // `latest` and only then throw on `o.stats.waiting` — leaving consumers
        // with a non-null overview whose `stats` is undefined (a render crash).
        const st = o?.stats;
        const tp = o?.throughput;
        const totals = fullStats?.stats;
        if (!st || !tp || !totals) throw new Error('malformed telemetry body');
        const fields = [
          st.waiting,
          st.active,
          st.delayed,
          st.completed,
          st.dlq,
          st.totalPushed,
          st.totalPulled,
          st.totalCompleted,
          st.totalFailed,
          st.uptime,
          tp.pushPerSec,
          tp.pullPerSec,
          tp.completePerSec,
          tp.failPerSec,
          totals.waiting,
          totals.prioritized,
          totals.active,
          totals.delayed,
          totals['waiting-children'],
        ];
        if (!fields.every((value) => typeof value === 'number' && Number.isFinite(value))) {
          throw new Error('malformed telemetry numeric metrics');
        }
        const p = tp.pushPerSec;
        const c = tp.completePerSec;
        const f = tp.failPerSec;
        const depth =
          totals.waiting +
          totals.prioritized +
          totals.active +
          totals.delayed +
          totals['waiting-children'];
        // Skipped ticks (hidden tab, in-flight, errors) leave no hole in the
        // arrays, so a resumed series would silently span the gap while the
        // index→seconds axis (and depthTrend) still read it as 1 Hz. Restart
        // the window instead of stitching two eras together — but only after 4
        // intervals of slack: one skipped tick is ordinary jitter (a slow reply
        // makes the next tick find `inFlight` set), and resetting a 60-point
        // chart for that would leave it permanently stuck at a single point.
        const gap = lastSampleAt.current > 0 && tickAt - lastSampleAt.current > 4 * SAMPLE_MS;
        lastSampleAt.current = tickAt;
        lastErrKey = null;
        setSnapshot((prev) => {
          const s = prev.version === sessionVersion && !gap ? prev.series : EMPTY_SERIES;
          return {
            version: sessionVersion,
            latest: o,
            error: null,
            series: {
              push: [...s.push, p].slice(-windowSize),
              complete: [...s.complete, c].slice(-windowSize),
              fail: [...s.fail, f].slice(-windowSize),
              depth: [...s.depth, depth].slice(-windowSize),
            },
          };
        });
      } catch (e) {
        // Transient for the series (no point appended), but surfaced so a page
        // can tell "sampler is down" from "server is idle".
        if (!controller.signal.aborted && generation.current === myGeneration) {
          const status = (e as { status?: unknown } | null)?.status;
          if (status === 401) {
            authPaused = true;
            stopTimer();
          }
          const err = e instanceof Error ? e : new Error(String(e));
          const errKey = `${err.name}\u0000${typeof status === 'number' ? status : ''}\u0000${err.message}`;
          if (lastErrKey !== errKey) {
            lastErrKey = errKey;
            setSnapshot((prev) =>
              prev.version === sessionVersion
                ? { ...prev, error: err }
                : { version: sessionVersion, series: EMPTY_SERIES, latest: null, error: err }
            );
          }
        }
      } finally {
        inFlight = false;
      }
    };
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const startTimer = () => {
      if (intervalId === null && !authPaused) intervalId = setInterval(tick, SAMPLE_MS);
    };
    const stopTimer = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };
    void tick();
    if (!hidden()) startTimer();
    const onVisibility = () => {
      if (controller.signal.aborted || authPaused) return;
      if (hidden()) {
        stopTimer();
      } else {
        startTimer();
        void tick();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      stopTimer();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      controller.abort();
      if (generation.current === myGeneration) generation.current += 1;
    };
  }, [windowSize, baseUrl, token, sessionVersion]);

  return snapshot.version === sessionVersion
    ? { ...snapshot.series, latest: snapshot.latest, error: snapshot.error }
    : { ...EMPTY_SERIES, latest: null, error: null };
}

/**
 * Backlog trend from a depth series: the average per-second slope over the
 * window. Positive = accumulating (arriving faster than draining), negative =
 * draining. Returns { slope, label, draining }.
 *
 * `sampleMs` is the series' sampling period — the regression runs on array
 * indices, so a caller sampling at anything other than 1 Hz must say so or the
 * slope (and the ±0.05 jobs/sec dead band) is off by that factor.
 */
export function depthTrend(
  depth: number[],
  sampleMs = SAMPLE_MS
): {
  slope: number;
  label: string;
  draining: boolean;
} {
  if (depth.length < 2) return { slope: 0, label: 'steady', draining: false };
  // Least-squares slope over the sampled points, rescaled to per-second.
  const n = depth.length;
  const xMean = (n - 1) / 2;
  const yMean = depth.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (depth[i] - yMean);
    den += (i - xMean) ** 2;
  }
  const perSample = den === 0 ? 0 : num / den;
  const slope = sampleMs > 0 ? perSample * (SAMPLE_MS / sampleMs) : perSample;
  const draining = slope < -0.05;
  const label = draining ? 'draining' : slope > 0.05 ? 'accumulating' : 'steady';
  return { slope, label, draining };
}
