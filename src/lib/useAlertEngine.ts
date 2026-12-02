import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { METRIC_LABELS, useAlertsStore } from '@/components/dashboard/stores/alertsStore';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import {
  alertMetricValue,
  allQueues,
  type Breach,
  compareAlertMetric,
  createAlertMetricIndex,
  parseAlertOverview,
  parseAlertQueueSummary,
  sameBreaches,
} from './alertEngineMetrics';
import { notifyAlertBreaches } from './alertEngineNotifications';
import {
  type AlertServerTarget,
  alertConnectionIdentity,
  alertServerTarget,
  createAlertTickClient,
} from './alertEngineTransport';

export type { Breach } from './alertEngineMetrics';
export { allQueues, parseAlertOverview, parseAlertQueueSummary } from './alertEngineMetrics';
export type { AlertQueueClient } from './alertEngineTransport';
export { alertConnectionIdentity } from './alertEngineTransport';

const POLL_MS = 15_000;
const COOLDOWN_MS = 60_000;

interface AlertRuntime {
  breaching: Breach[];
  status: 'idle' | 'checking' | 'live' | 'degraded';
  error: string | null;
  connectionIdentity: string | null;
  setBreaching: (breaches: Breach[]) => void;
}

export const useAlertRuntimeStore = create<AlertRuntime>((set) => ({
  breaching: [],
  status: 'idle',
  error: null,
  connectionIdentity: null,
  setBreaching: (breaching) => set({ breaching }),
}));

function publishRuntime(next: Omit<AlertRuntime, 'setBreaching'>): void {
  const prev = useAlertRuntimeStore.getState();
  const sameList = sameBreaches(prev.breaching, next.breaching);
  if (
    sameList &&
    prev.status === next.status &&
    prev.error === next.error &&
    prev.connectionIdentity === next.connectionIdentity
  )
    return;
  useAlertRuntimeStore.setState({ ...next, breaching: sameList ? prev.breaching : next.breaching });
}

const perfNow = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);

/** Request desktop notification permission from a user gesture. */
export async function enableNotifications(): Promise<NotificationPermission> {
  if (typeof Notification === 'undefined') return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

/** Mount once to evaluate enabled browser-local alert rules. */
export function useAlertEngine() {
  const rules = useAlertsStore((state) => state.rules);
  const connectionIdentity = useConnectionStore((state) =>
    alertConnectionIdentity(state.baseUrl, state.token)
  );
  const wasBreaching = useRef<Map<string, boolean>>(new Map());
  const lastNotified = useRef<Map<string, number>>(new Map());
  const breachSince = useRef<Map<string, number>>(new Map());
  const breachSinceMono = useRef<Map<string, number>>(new Map());
  const lastBreach = useRef<Map<string, Breach>>(new Map());
  const clockRef = useRef<{ wall: number; perf: number; mono: number } | null>(null);
  const refsConnection = useRef(connectionIdentity);
  const engineGeneration = useRef(0);
  const signature = JSON.stringify(
    rules
      .filter((rule) => rule.enabled)
      .map((rule) => [rule.id, rule.metric, rule.operator, rule.threshold, rule.queue])
  );

  useEffect(() => {
    const clearEvaluationState = () => {
      for (const map of [wasBreaching, lastNotified, breachSince, breachSinceMono, lastBreach]) {
        map.current.clear();
      }
    };
    const pruneInactiveRules = (liveIds: Set<string>) => {
      for (const id of [...wasBreaching.current.keys()]) {
        if (liveIds.has(id)) continue;
        for (const map of [wasBreaching, lastNotified, breachSince, breachSinceMono, lastBreach]) {
          map.current.delete(id);
        }
      }
    };
    const nextMonoNow = (wallNow: number): number => {
      const pNow = perfNow();
      const prev = clockRef.current;
      if (!prev) {
        clockRef.current = { wall: wallNow, perf: pNow, mono: Math.max(1, wallNow) };
        return clockRef.current.mono;
      }
      const wallDelta = wallNow - prev.wall;
      const perfDelta = Math.max(0, pNow - prev.perf);
      const mono = prev.mono + (wallDelta >= 0 ? Math.max(wallDelta, perfDelta) : perfDelta);
      clockRef.current = { wall: wallNow, perf: pNow, mono };
      return mono;
    };

    const identityChanged = refsConnection.current !== connectionIdentity;
    if (identityChanged) {
      refsConnection.current = connectionIdentity;
      clearEvaluationState();
    }

    if (signature === '[]') {
      clearEvaluationState();
      publishRuntime({ breaching: [], status: 'idle', error: null, connectionIdentity });
      return;
    }

    const enabledIds = new Set(
      useAlertsStore
        .getState()
        .rules.filter((rule) => rule.enabled)
        .map((rule) => rule.id)
    );
    pruneInactiveRules(enabledIds);
    const previousBreaches = identityChanged
      ? []
      : useAlertRuntimeStore.getState().breaching.filter((breach) => enabledIds.has(breach.ruleId));
    publishRuntime({
      breaching: previousBreaches,
      status: 'checking',
      error: null,
      connectionIdentity,
    });

    let target: AlertServerTarget;
    try {
      target = alertServerTarget(connectionIdentity);
    } catch (error) {
      publishRuntime({
        breaching: [],
        status: 'degraded',
        error: `Alert evaluation failed: ${(error as Error).message}`,
        connectionIdentity,
      });
      return;
    }

    const controller = new AbortController();
    const generation = ++engineGeneration.current;
    let cancelled = false;
    let inFlight = false;
    const ownsTarget = () => {
      if (cancelled || engineGeneration.current !== generation) return false;
      const current = useConnectionStore.getState();
      return alertConnectionIdentity(current.baseUrl, current.token) === connectionIdentity;
    };

    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const requestedRules = useAlertsStore.getState().rules.filter((rule) => rule.enabled);
        const needsSummary = requestedRules.some(
          (rule) =>
            rule.metric === 'waiting' || rule.metric === 'failed' || rule.metric === 'error_rate'
        );
        const needsQueues = requestedRules.some((rule) => rule.metric === 'dlq');
        const client = createAlertTickClient(target, controller.signal);
        const [summary, queues, overview] = await Promise.all([
          needsSummary
            ? client
                .queuesSummary()
                .then(parseAlertQueueSummary)
                .catch(() => null)
            : Promise.resolve(null),
          needsQueues ? allQueues(client) : Promise.resolve(null),
          client
            .overview()
            .then(parseAlertOverview)
            .catch(() => null),
        ]);
        if (!ownsTarget()) return;
        const active = useAlertsStore.getState().rules.filter((rule) => rule.enabled);
        const liveIds = new Set(active.map((rule) => rule.id));
        pruneInactiveRules(liveIds);
        if (!overview) {
          const breaching = useAlertRuntimeStore
            .getState()
            .breaching.filter((breach) => liveIds.has(breach.ruleId));
          if (!ownsTarget()) return;
          publishRuntime({
            breaching,
            status: 'degraded',
            error: 'The bunqueue overview endpoint is unavailable; alert results may be stale.',
            connectionIdentity,
          });
          return;
        }

        const wallNow = Date.now();
        const monoNow = nextMonoNow(wallNow);
        const metricIndex = createAlertMetricIndex({ summary, queues, overview });
        const breaches: Breach[] = [];
        const fresh: Breach[] = [];
        let hasUnknownRule = false;
        for (const rule of active) {
          const value = alertMetricValue(rule, metricIndex);
          if (value == null) {
            hasUnknownRule = true;
            const previous = wasBreaching.current.get(rule.id)
              ? lastBreach.current.get(rule.id)
              : undefined;
            if (previous) breaches.push(previous);
            continue;
          }
          const isBreach = compareAlertMetric(value, rule.operator, rule.threshold);
          const was = wasBreaching.current.get(rule.id) ?? false;
          if (isBreach) {
            const since = was ? (breachSince.current.get(rule.id) ?? wallNow) : wallNow;
            const sinceMono = was ? (breachSinceMono.current.get(rule.id) ?? monoNow) : monoNow;
            breachSince.current.set(rule.id, since);
            breachSinceMono.current.set(rule.id, sinceMono);
            const breach: Breach = {
              ruleId: rule.id,
              ruleName: rule.name,
              metricLabel: METRIC_LABELS[rule.metric],
              operator: rule.operator,
              threshold: rule.threshold,
              value,
              queue: rule.queue,
              at: since,
            };
            breaches.push(breach);
            lastBreach.current.set(rule.id, breach);
            const notifiedAt = lastNotified.current.get(rule.id);
            if (
              notifiedAt === undefined ||
              (monoNow - notifiedAt > COOLDOWN_MS && notifiedAt < sinceMono)
            ) {
              fresh.push(breach);
              lastNotified.current.set(rule.id, monoNow);
            }
          } else {
            breachSince.current.delete(rule.id);
            breachSinceMono.current.delete(rule.id);
            lastBreach.current.delete(rule.id);
          }
          wasBreaching.current.set(rule.id, isBreach);
        }
        if (!ownsTarget()) return;
        notifyAlertBreaches(fresh);
        const partialFailure =
          (needsSummary && !summary) || (needsQueues && !queues) || hasUnknownRule;
        publishRuntime({
          breaching: breaches,
          status: partialFailure ? 'degraded' : 'live',
          error: partialFailure
            ? 'Some alert rules could not be evaluated; affected results remain unknown.'
            : null,
          connectionIdentity,
        });
      } catch (error) {
        if (!ownsTarget()) return;
        publishRuntime({
          breaching: useAlertRuntimeStore.getState().breaching,
          status: 'degraded',
          error: `Alert evaluation failed: ${(error as Error).message}`,
          connectionIdentity,
        });
      } finally {
        inFlight = false;
      }
    };

    void tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      if (engineGeneration.current === generation) engineGeneration.current += 1;
      controller.abort();
      clearInterval(timer);
    };
  }, [signature, connectionIdentity]);
}
