import { useEffect, useRef, useState } from 'react';
import { useControlConnectionEpoch } from '@/lib/controlConnectionEpoch';
import { depthTrend } from '@/lib/useThroughputSeries';
import { DEPTH_SAMPLE_MS, MAX_DEPTH_POINTS } from './model';

export interface QueueDepthCounts {
  waiting?: number;
  prioritized?: number;
  active?: number;
  delayed?: number;
  'waiting-children'?: number;
  paused?: number;
}

const monoNow = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function useQueueDepth(name: string, counts?: QueueDepthCounts | null) {
  const connectionEpoch = useControlConnectionEpoch();
  const scope = `${connectionEpoch}\u0000${name}`;
  const [series, setSeries] = useState<{ scope: string; values: number[] }>(() => ({
    scope,
    values: [],
  }));
  const currentDepthRef = useRef<number | null>(null);

  useEffect(() => {
    currentDepthRef.current = null;
    const hidden = () => globalThis.document?.hidden ?? false;
    let interval: ReturnType<typeof setInterval> | null = null;
    let lastSampleAt = 0;
    const sample = () => {
      const value = currentDepthRef.current;
      if (value == null) return;
      const now = monoNow();
      const gap = lastSampleAt > 0 && now - lastSampleAt > 4 * DEPTH_SAMPLE_MS;
      lastSampleAt = now;
      setSeries((current) => {
        const prior = !gap && current.scope === scope ? current.values : [];
        if (prior.length >= MAX_DEPTH_POINTS && prior.every((entry) => entry === value)) {
          return current;
        }
        return {
          scope,
          values: [...prior, value].slice(-MAX_DEPTH_POINTS),
        };
      });
    };
    const start = () => {
      if (interval === null) interval = setInterval(sample, DEPTH_SAMPLE_MS);
    };
    const stop = () => {
      if (interval !== null) {
        clearInterval(interval);
        interval = null;
      }
    };
    if (!hidden()) start();
    const onVisibility = () => {
      if (hidden()) stop();
      else start();
    };
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [scope]);

  useEffect(() => {
    if (!counts) {
      currentDepthRef.current = null;
      return;
    }
    currentDepthRef.current =
      (counts.waiting ?? 0) +
      (counts.prioritized ?? 0) +
      (counts.active ?? 0) +
      (counts.delayed ?? 0) +
      (counts['waiting-children'] ?? 0) +
      (counts.paused ?? 0);
  }, [counts, scope]);

  const depth = series.scope === scope ? series.values : [];
  // Samples are DEPTH_SAMPLE_MS apart, not depthTrend's 1 Hz default.
  return { depth, trend: depthTrend(depth, DEPTH_SAMPLE_MS) };
}
