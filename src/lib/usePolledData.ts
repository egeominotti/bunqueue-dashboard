import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';

export interface PolledData<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  /** Resolves after the requested (or coalesced follow-up) refresh settles. */
  refetch: () => Promise<void>;
}

/**
 * First tick always fetches (so a background-opened tab does not stay stuck on
 * "Loading…"); later ticks fetch only while visible. Pure factory for tests.
 */
export function createPollGate(isHidden: () => boolean): () => boolean {
  let first = true;
  return () => {
    if (first) {
      first = false;
      return true;
    }
    return !isHidden();
  };
}

const UNSET_KEY = Symbol('unset');

function errorFingerprint(error: unknown): string {
  if (error instanceof Error) {
    const status = (error as { status?: unknown }).status;
    return `${error.name}\u0000${typeof status === 'number' ? status : ''}\u0000${error.message}`;
  }
  return String(error);
}

function isAuthRejection(error: unknown): boolean {
  return (
    error !== null && typeof error === 'object' && (error as { status?: unknown }).status === 401
  );
}

interface PolledState<T> {
  dataView: number;
  errorView: number;
  loadingView: number;
  data: T | null;
  error: Error | null;
  loading: boolean;
}

const INITIAL_STATE: PolledState<never> = {
  dataView: 0,
  errorView: 0,
  loadingView: 0,
  data: null,
  error: null,
  loading: true,
};

export interface PollOptions {
  /** Override the global refresh interval for rarely-changing data. */
  intervalMs?: number;
}

/**
 * Self-scheduling, visibility-aware, sequence-guarded, render-stable polling hook.
 * Keeps the last good data while refreshing, stops background timers when hidden,
 * pauses on HTTP 401 until target/token changes or manual refetch, and never
 * calls setState after unmount.
 */
export function usePolledData<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: unknown[] = [],
  options: PollOptions = {}
): PolledData<T> {
  const globalRefresh = useConnectionStore((s) => s.refreshMs);
  // Retarget immediately when Settings/AuthGate changes either backend credential.
  const connectionIdentity = useConnectionStore((s) =>
    JSON.stringify([s.activeProfileId, s.baseUrl, s.agentBaseUrl, s.token, s.agentToken])
  );
  const refreshMs = options.intervalMs ?? globalRefresh;

  // Compute a render-time view generation from connection + caller deps (Object.is).
  const nextInputs = [connectionIdentity, ...deps];
  const [viewState, setViewState] = useState<{ inputs: unknown[]; version: number }>(() => ({
    inputs: nextInputs,
    version: 1,
  }));
  const inputsChanged =
    viewState.inputs.length !== nextInputs.length ||
    viewState.inputs.some((value, index) => !Object.is(value, nextInputs[index]));
  const viewVersion = inputsChanged ? viewState.version + 1 : viewState.version;
  if (inputsChanged) setViewState({ inputs: nextInputs, version: viewVersion });

  const [state, setState] = useState<PolledState<T>>(INITIAL_STATE);

  const fetcherRef = useRef(fetcher);
  const mounted = useRef(true);
  const gen = useRef(0);
  // Change-detection + state mirrors so a steady poll issues zero setState calls.
  const lastKey = useRef<string | typeof UNSET_KEY>(UNSET_KEY);
  const lastErrorKey = useRef<string | null>(null);
  const loadingRef = useRef(true);
  // The public refetch callback stays stable while each effect generation
  // installs its own scheduler behind it.
  const schedulerRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const refreshMsRef = useRef(refreshMs);
  const rescheduleRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    fetcherRef.current = fetcher;
    refreshMsRef.current = refreshMs;
  });

  const load = useCallback(
    async (myGen: number, myView: number, signal: AbortSignal): Promise<boolean> => {
      try {
        const result = await fetcherRef.current(signal);
        if (!mounted.current || myGen !== gen.current) return false;
        let key: string;
        try {
          key = JSON.stringify(result) ?? '__undefined__';
        } catch {
          key = String(Math.random());
        }
        const dataChanged = key !== lastKey.current;
        const errorCleared = lastErrorKey.current !== null;
        const loadingCleared = loadingRef.current;
        if (dataChanged) lastKey.current = key;
        if (errorCleared) lastErrorKey.current = null;
        if (loadingCleared) loadingRef.current = false;
        if (dataChanged || errorCleared || loadingCleared) {
          setState((prev) => ({
            dataView: myView,
            data: dataChanged ? result : prev.data,
            errorView: errorCleared ? 0 : prev.errorView,
            error: errorCleared ? null : prev.error,
            loadingView: myView,
            loading: false,
          }));
        }
        return false;
      } catch (e) {
        if (!mounted.current || myGen !== gen.current) return false;
        const nextErrKey = errorFingerprint(e);
        const errorChanged = lastErrorKey.current !== nextErrKey;
        const loadingCleared = loadingRef.current;
        if (errorChanged) lastErrorKey.current = nextErrKey;
        if (loadingCleared) loadingRef.current = false;
        if (errorChanged || loadingCleared) {
          setState((prev) => ({
            ...prev,
            errorView: myView,
            error: errorChanged ? (e as Error) : prev.error,
            loadingView: myView,
            loading: false,
          }));
        }
        return isAuthRejection(e);
      }
    },
    []
  );

  const refetch = useCallback(() => schedulerRef.current(), []);

  useEffect(() => {
    mounted.current = true;
    const myGen = ++gen.current;
    // One cancellation signal per deps/connection generation.
    const lifecycle = new AbortController();
    // Reset change-detection mirrors; viewVersion gates stale state during render.
    lastKey.current = UNSET_KEY;
    lastErrorKey.current = null;
    loadingRef.current = true;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let running = false;
    let authPaused = false;
    let refreshPending = false;
    let pendingRefreshResolvers: Array<() => void> = [];
    const hidden = () => globalThis.document?.hidden ?? false;
    const gate = createPollGate(hidden);

    const clearTimer = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };

    const armNextTick = () => {
      if (stopped || authPaused || hidden()) return;
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        void request(false);
      }, refreshMsRef.current);
    };

    const run = async (): Promise<void> => {
      running = true;
      let rejectedAuth = false;
      try {
        rejectedAuth = await load(myGen, viewVersion, lifecycle.signal);
      } finally {
        running = false;
        authPaused = rejectedAuth;
        if (!stopped) {
          if (refreshPending) {
            refreshPending = false;
            const resolvers = pendingRefreshResolvers;
            pendingRefreshResolvers = [];
            void request(true).finally(() => {
              for (const resolve of resolvers) resolve();
            });
          } else {
            armNextTick();
          }
        }
      }
    };

    function request(force: boolean): Promise<void> {
      if (stopped) return Promise.resolve();
      if (force) authPaused = false;
      if (running) {
        if (!force) return Promise.resolve();
        refreshPending = true;
        return new Promise((resolve) => pendingRefreshResolvers.push(resolve));
      }
      clearTimer();
      // The gate lets the FIRST interval fetch run even while hidden; explicit
      // refetches are always honored because callers requested fresh data now.
      if (!force && !gate()) return Promise.resolve();
      return run();
    }

    const scheduleRefresh = () => request(true);
    const reschedule = () => {
      if (!stopped && !running && timer !== null) armNextTick();
    };
    schedulerRef.current = scheduleRefresh;
    rescheduleRef.current = reschedule;
    void request(false);

    // Pause timers while hidden and fetch once immediately when returning to focus.
    const onVisible = () => {
      if (stopped) return;
      if (hidden()) {
        clearTimer();
        return;
      }
      if (!running && !authPaused) void request(true);
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisible);
    }

    return () => {
      stopped = true;
      mounted.current = false;
      lifecycle.abort();
      clearTimer();
      for (const resolve of pendingRefreshResolvers) resolve();
      pendingRefreshResolvers = [];
      if (schedulerRef.current === scheduleRefresh) {
        schedulerRef.current = () => Promise.resolve();
      }
      if (rescheduleRef.current === reschedule) rescheduleRef.current = null;
      if (gen.current === myGen) gen.current += 1;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisible);
      }
    };
  }, [viewVersion, load]);

  useEffect(() => {
    rescheduleRef.current?.();
  }, [refreshMs]);

  const dataBelongsToView = state.dataView === viewVersion;
  const errorBelongsToView = state.errorView === viewVersion;
  return {
    data: dataBelongsToView ? state.data : null,
    error: errorBelongsToView ? state.error : null,
    loading: state.loadingView === viewVersion ? state.loading : true,
    refetch,
  };
}
