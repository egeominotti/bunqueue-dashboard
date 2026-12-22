import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getBaseUrl, useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { BqError, captureServerRequestTarget } from '@/lib/bq';
import { isDemo } from '@/lib/demo/isDemo';
import { usePageSearchParams } from '@/lib/usePageSearchParams';
import { useScopedState } from '@/lib/useScopedState';
import { DEMO_FLOW_ROOT } from '../domain/flowConstants';
import type { Graph } from '../domain/flowSnapshot';
import {
  FlowSnapshotError,
  type FlowTraversalOptions,
  flowJobIdError,
  resolveFlowRoot,
} from '../domain/flowSnapshot';
import { walkFlow } from '../domain/flowTraversal';
import {
  type FlowToolMode,
  flowSearchParams,
  patchFlowSearchParams,
  readFlowUrlState,
} from '../domain/flowUrlState';
import { pushRecentFlow, readRecentFlows } from '../domain/recentFlows';

interface LoadedFlow {
  seed: string;
  graph: Graph;
  defaultSelected: string;
}

export function useFlowExplorer() {
  const [params, setParams] = usePageSearchParams();
  const fallbackRoot = isDemo() ? DEMO_FLOW_ROOT : '';
  const serializedParams = params.toString();
  const urlState = useMemo(
    () => readFlowUrlState(new URLSearchParams(serializedParams), fallbackRoot),
    [fallbackRoot, serializedParams]
  );
  const rootParam = urlState.root;
  const baseUrl = useConnectionStore((state) => state.baseUrl);
  const token = useConnectionStore((state) => state.token);
  const targetBaseUrl = getBaseUrl();
  const [connectionSeq, setConnectionSeq] = useState(0);
  const [invalidSeed, setInvalidSeed] = useState<{ scope: string; seed: string } | null>(null);
  const loadScope = `${baseUrl}\u0000${token}\u0000${connectionSeq}\u0000${urlState.mode}\u0000${rootParam}`;
  const activeInvalidSeed = invalidSeed?.scope === loadScope ? invalidSeed.seed : null;
  const effectiveSeed = activeInvalidSeed ?? rootParam;
  const effectiveScope = `${loadScope}\u0000${activeInvalidSeed ?? ''}`;
  const defaultLoading =
    urlState.mode === 'explore' && activeInvalidSeed === null && Boolean(rootParam.trim());
  const defaultError = useMemo(() => {
    if (!activeInvalidSeed) return null;
    const message = flowJobIdError(activeInvalidSeed);
    return message ? new FlowSnapshotError(message) : null;
  }, [activeInvalidSeed]);
  const recentScope = `${targetBaseUrl}\u0000${token}\u0000${connectionSeq}`;
  const initialRecent = useMemo(
    () => (token ? [] : readRecentFlows(targetBaseUrl, true)),
    [targetBaseUrl, token]
  );

  const [input, setInput] = useScopedState(effectiveScope, effectiveSeed);
  const [snapshot, setSnapshot] = useScopedState<LoadedFlow | null>(effectiveScope, null);
  const [loading, setLoading] = useScopedState(effectiveScope, defaultLoading);
  const [error, setError] = useScopedState<Error | null>(effectiveScope, defaultError);
  const [recent, setRecent] = useScopedState(recentScope, initialRecent);
  const recentRef = useRef(initialRecent);
  const requestId = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const connectionIdentity = useRef(currentConnectionIdentity());
  const lastAttemptedSeed = useRef(rootParam);
  const graph = snapshot?.seed === rootParam ? snapshot.graph : null;
  const selected = graph
    ? urlState.node && graph.jobs.has(urlState.node)
      ? urlState.node
      : (snapshot?.defaultSelected ?? null)
    : null;

  const updateUrl = useCallback(
    (patch: Parameters<typeof patchFlowSearchParams>[1], replace = false) => {
      setParams((current) => patchFlowSearchParams(current, patch, fallbackRoot), { replace });
    },
    [fallbackRoot, setParams]
  );

  const fetchFlow = useCallback(
    async (seed: string) => {
      const live = useConnectionStore.getState();
      if (live.baseUrl !== baseUrl || live.token !== token) return;
      activeRequest.current?.abort();
      activeRequest.current = null;
      const mine = ++requestId.current;
      const id = seed.trim();
      lastAttemptedSeed.current = id;
      if (!id) return;
      const target = captureServerRequestTarget();
      const expectedConnection = currentConnectionIdentity();
      const controller = new AbortController();
      activeRequest.current = controller;
      const isCurrent = () =>
        mounted.current &&
        mine === requestId.current &&
        !controller.signal.aborted &&
        expectedConnection === currentConnectionIdentity();
      try {
        const options: FlowTraversalOptions = { target, signal: controller.signal };
        const root = await resolveFlowRoot(id, options);
        const limitations = root.missingParent
          ? [
              `Ancestor ${root.missingParent} is no longer available. The graph starts at the oldest surviving node.`,
            ]
          : [];
        const next = await walkFlow(root.id, root.job, {
          ...options,
          seedPath: root.path,
          limitations,
        });
        if (!isCurrent()) return;
        setError(null);
        setSnapshot({ seed: id, graph: next, defaultSelected: root.id });
        if (next.jobs.size > 1) {
          const updated = pushRecentFlow(
            target.baseUrl,
            recentRef.current,
            { root: root.id, nodes: next.jobs.size, at: Date.now() },
            useConnectionStore.getState().token.length === 0
          );
          recentRef.current = updated;
          setRecent(updated);
        }
      } catch (caught) {
        if (isCurrent())
          setError(caught instanceof Error ? caught : new Error('Failed to load flow'));
      } finally {
        if (activeRequest.current === controller) activeRequest.current = null;
        if (isCurrent()) setLoading(false);
      }
    },
    [baseUrl, setError, setLoading, setRecent, setSnapshot, token]
  );

  const load = useCallback(
    async (seed: string) => {
      const live = useConnectionStore.getState();
      if (live.baseUrl !== baseUrl || live.token !== token) return;
      activeRequest.current?.abort();
      activeRequest.current = null;
      const id = seed.trim();
      lastAttemptedSeed.current = id;
      setSnapshot(null);
      setError(null);
      const idError = id ? flowJobIdError(id) : null;
      if (!id || idError) {
        requestId.current += 1;
        if (idError) setError(new FlowSnapshotError(idError));
        setLoading(false);
        return;
      }
      setLoading(true);
      await fetchFlow(id);
    },
    [baseUrl, fetchFlow, setError, setLoading, setSnapshot, token]
  );

  useEffect(() => {
    mounted.current = true;
    connectionIdentity.current = currentConnectionIdentity();
    const unsubscribe = useConnectionStore.subscribe(() => {
      const next = currentConnectionIdentity();
      if (next === connectionIdentity.current) return;
      connectionIdentity.current = next;
      const state = useConnectionStore.getState();
      recentRef.current = state.token ? [] : readRecentFlows(getBaseUrl(), true);
      lastAttemptedSeed.current = '';
      requestId.current += 1;
      activeRequest.current?.abort();
      activeRequest.current = null;
      if (!mounted.current) return;
      setInvalidSeed(null);
      setConnectionSeq((seq) => seq + 1);
    });
    return () => {
      mounted.current = false;
      unsubscribe();
      requestId.current += 1;
      activeRequest.current?.abort();
    };
  }, []);

  useEffect(() => {
    recentRef.current = initialRecent;
  }, [initialRecent]);

  useEffect(() => {
    const next = { ...urlState };
    if (graph && (!next.node || !graph.jobs.has(next.node))) {
      next.node = snapshot?.defaultSelected ?? null;
    }
    const canonical = flowSearchParams(next).toString();
    if (canonical !== serializedParams) setParams(canonical, { replace: true });
  }, [graph, serializedParams, setParams, snapshot?.defaultSelected, urlState]);

  useEffect(() => {
    if (urlState.mode !== 'explore' || activeInvalidSeed !== null || !rootParam.trim()) {
      if (urlState.mode === 'explore') lastAttemptedSeed.current = activeInvalidSeed ?? '';
      activeRequest.current?.abort();
      activeRequest.current = null;
      return;
    }
    void fetchFlow(rootParam);
  }, [activeInvalidSeed, fetchFlow, rootParam, urlState.mode]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const id = input.trim();
    if (!id) return;
    if (flowJobIdError(id)) return void load(id);
    setInvalidSeed(null);
    if (id === rootParam && activeInvalidSeed === null) void load(id);
    else updateUrl({ root: id, mode: 'explore', node: null });
  };
  const openRecent = (root: string) => {
    const id = root.trim();
    if (flowJobIdError(id)) {
      if (urlState.mode !== 'explore') {
        lastAttemptedSeed.current = id;
        setInvalidSeed({
          scope: `${baseUrl}\u0000${token}\u0000${connectionSeq}\u0000explore\u0000${fallbackRoot}`,
          seed: id,
        });
        updateUrl({ root: '', mode: 'explore', node: null });
        return;
      }
      setInput(id);
      return void load(id);
    }
    setInvalidSeed(null);
    setInput(id);
    const reloadCurrent =
      id === rootParam && urlState.mode === 'explore' && activeInvalidSeed === null;
    updateUrl({ root: id, mode: 'explore', node: null });
    if (reloadCurrent) void load(id);
  };
  const retry = useCallback(
    () => void load(lastAttemptedSeed.current || rootParam || input),
    [input, load, rootParam]
  );
  const setMode = (mode: FlowToolMode) => updateUrl({ mode });
  const setSelected = useCallback(
    (node: string) => {
      if (graph?.jobs.has(node)) updateUrl({ node });
    },
    [graph, updateUrl]
  );
  return {
    input,
    setInput,
    rootParam,
    mode: urlState.mode,
    setMode,
    graph,
    selected,
    setSelected,
    loading,
    error,
    recent,
    load,
    retry,
    submit,
    openRecent,
  };
}

function currentConnectionIdentity(): string {
  const { token } = useConnectionStore.getState();
  return JSON.stringify([getBaseUrl(), token]);
}

export function isFlowConnectionFailure(error: Error): boolean {
  return (
    (error instanceof BqError && error.status === 0) ||
    ['TypeError', 'AbortError', 'TimeoutError'].includes(error.name)
  );
}
