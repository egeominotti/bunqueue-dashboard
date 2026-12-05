import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  type ConnectionProfile,
  useConnectionStore,
} from '@/components/dashboard/stores/connectionStore';
import { createPollGate } from '@/lib/usePolledData';
import { type FleetNodeSnapshot, probeFleetWithTelemetry } from './fleetClient';

const FLEET_POLL_INTERVAL_MS = 10_000;
const UNSET_KEY = Symbol('unset');

let credentialEpoch = 0;
const epochListeners = new Set<() => void>();

useConnectionStore.subscribe((next, previous) => {
  // Switching activeProfileId swaps in-memory tokens to another profile's cache
  // without mutating any credential; only same-profile token edits re-probe.
  if (
    next.activeProfileId === previous.activeProfileId &&
    (next.token !== previous.token || next.agentToken !== previous.agentToken)
  ) {
    credentialEpoch += 1;
    for (const listener of epochListeners) listener();
  }
});

function subscribeEpoch(listener: () => void): () => void {
  epochListeners.add(listener);
  return () => epochListeners.delete(listener);
}

function getCredentialEpoch(): number {
  return credentialEpoch;
}

export function useFleetSnapshots(
  profilesKey: string,
  options: {
    intervalMs?: number;
    probe?: (profileIds: readonly string[], signal?: AbortSignal) => Promise<FleetNodeSnapshot[]>;
  } = {}
) {
  const intervalMs = options.intervalMs ?? FLEET_POLL_INTERVAL_MS;
  const probe = options.probe ?? probeFleetWithTelemetry;
  const credEpoch = useSyncExternalStore(subscribeEpoch, getCredentialEpoch, getCredentialEpoch);
  const fleetKey = `${credEpoch}:${profilesKey}`;

  const [state, setState] = useState<{
    key: string;
    data: FleetNodeSnapshot[] | null;
    error: Error | null;
    loading: boolean;
  }>({ key: fleetKey, data: null, error: null, loading: true });

  const schedulerRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const refetch = useCallback(() => schedulerRef.current(), []);

  useEffect(() => {
    const profileIds = (JSON.parse(profilesKey) as ConnectionProfile[]).map(
      (profile) => profile.id
    );
    const controller = new AbortController();
    let stopped = false;
    let running = false;
    let refreshPending = false;
    let pendingResolvers: Array<() => void> = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastKey: string | typeof UNSET_KEY = UNSET_KEY;
    let lastErrorMessage: string | null = null;
    const hidden = () => globalThis.document?.hidden ?? false;
    const gate = createPollGate(hidden);

    const clearTimer = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };

    const armNext = () => {
      if (stopped || hidden()) return;
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        void request(false);
      }, intervalMs);
    };

    const run = async (): Promise<void> => {
      running = true;
      try {
        const snapshots = await probe(profileIds, controller.signal);
        if (stopped || controller.signal.aborted) return;
        const serialized = JSON.stringify(snapshots);
        if (serialized !== lastKey || lastErrorMessage !== null) {
          lastKey = serialized;
          lastErrorMessage = null;
          setState({ key: fleetKey, data: snapshots, error: null, loading: false });
        } else {
          setState((prev) =>
            prev.key === fleetKey && !prev.loading
              ? prev
              : { ...prev, key: fleetKey, loading: false }
          );
        }
      } catch (failure) {
        if (stopped || controller.signal.aborted) return;
        const err = failure instanceof Error ? failure : new Error(String(failure));
        if (lastErrorMessage !== err.message) {
          lastErrorMessage = err.message;
          setState((prev) => ({
            key: fleetKey,
            data: prev.key === fleetKey ? prev.data : null,
            error: err,
            loading: false,
          }));
        }
      } finally {
        running = false;
        if (!stopped) {
          if (refreshPending) {
            refreshPending = false;
            const resolvers = pendingResolvers;
            pendingResolvers = [];
            void request(true).finally(() => {
              for (const resolve of resolvers) resolve();
            });
          } else {
            armNext();
          }
        }
      }
    };

    function request(force: boolean): Promise<void> {
      if (stopped) return Promise.resolve();
      if (running) {
        if (!force) return Promise.resolve();
        refreshPending = true;
        return new Promise((resolve) => pendingResolvers.push(resolve));
      }
      clearTimer();
      if (!force && !gate()) return Promise.resolve();
      return run();
    }

    const scheduleRefresh = () => request(true);
    schedulerRef.current = scheduleRefresh;
    void request(false);

    const onVisible = () => {
      if (stopped) return;
      if (hidden()) clearTimer();
      else if (!running) void request(true);
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      stopped = true;
      controller.abort();
      clearTimer();
      for (const resolve of pendingResolvers) resolve();
      pendingResolvers = [];
      if (schedulerRef.current === scheduleRefresh) {
        schedulerRef.current = () => Promise.resolve();
      }
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [fleetKey, intervalMs, probe, profilesKey]);

  const current = state.key === fleetKey;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: current ? state.loading : true,
    refetch,
  };
}
