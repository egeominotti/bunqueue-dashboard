import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_CONNECTION_PROFILES } from '@/components/dashboard/stores/connectionProfiles';
import {
  BASE_URL_ERROR,
  normalizeBaseUrl,
  useConnectionStore,
} from '@/components/dashboard/stores/connectionStore';
import {
  directTargetError,
  useServerConnectionPolicy,
} from '@/components/dashboard/stores/serverConnectionPolicy';
import { useScopedState } from '@/lib/useScopedState';
import { fetchHealthWithTimeout, fetchJsonWithTimeout } from './health';

type Notice = { ok: boolean; msg: string } | null;
const NAME_REQUIRED_ERROR = 'Node name is required.';

export function useConnectionProfileEditor() {
  const profiles = useConnectionStore((s) => s.profiles);
  const activeProfileId = useConnectionStore((s) => s.activeProfileId);
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const agentBaseUrl = useConnectionStore((s) => s.agentBaseUrl);
  const token = useConnectionStore((s) => s.token);
  const agentToken = useConnectionStore((s) => s.agentToken);
  const saveConnection = useConnectionStore((s) => s.saveConnection);
  const addProfile = useConnectionStore((s) => s.addProfile);
  const activateStoredProfile = useConnectionStore((s) => s.activateProfile);
  const removeProfile = useConnectionStore((s) => s.removeProfile);
  const directBrokers = useServerConnectionPolicy((s) => s.directBrokers);

  const activeProfile = profiles.find((candidate) => candidate.id === activeProfileId);
  const storedName = activeProfile?.name ?? 'Bunqueue';
  const draftScope = JSON.stringify([
    activeProfileId,
    storedName,
    baseUrl,
    agentBaseUrl,
    token,
    agentToken,
  ]);

  const [name, setName] = useScopedState(draftScope, storedName);
  const [url, setUrl] = useScopedState(draftScope, baseUrl);
  const [agentUrl, setAgentUrl] = useScopedState(draftScope, agentBaseUrl);
  const [tok, setTok] = useScopedState(draftScope, token);
  const [agentTok, setAgentTok] = useScopedState(draftScope, agentToken);
  const [testing, setTesting] = useScopedState<'server' | 'agent' | null>(draftScope, null);
  const [result, setResult] = useScopedState<Notice>(draftScope, null);
  const [nameError, setNameError] = useScopedState<string | null>(draftScope, null);
  const [urlError, setUrlError] = useScopedState<string | null>(draftScope, null);
  const [agentUrlError, setAgentUrlError] = useScopedState<string | null>(draftScope, null);
  const [noticeState, setNoticeState] = useState<{ profileId: string; notice: Notice } | null>(
    null
  );
  const saveNotice = noticeState?.profileId === activeProfileId ? noticeState.notice : null;
  const mounted = useRef(true);
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isDirty =
    name !== storedName ||
    url !== baseUrl ||
    agentUrl !== agentBaseUrl ||
    tok !== token ||
    agentTok !== agentToken;

  const clearSaveNotice = useCallback(() => {
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
    noticeTimer.current = null;
    if (mounted.current) setNoticeState(null);
  }, []);
  const showSaveNotice = useCallback(
    (notice: NonNullable<Notice>, profileId = activeProfileId) => {
      clearSaveNotice();
      setNoticeState({ profileId, notice });
      noticeTimer.current = setTimeout(() => {
        noticeTimer.current = null;
        if (mounted.current) {
          setNoticeState((prev) => (prev?.profileId === profileId ? null : prev));
        }
      }, 4000);
    },
    [activeProfileId, clearSaveNotice]
  );
  const invalidateTest = useCallback(() => {
    generation.current += 1;
    controller.current?.abort(new DOMException('Connection test superseded', 'AbortError'));
    controller.current = null;
    if (mounted.current) {
      setTesting(null);
      setResult(null);
    }
  }, [setResult, setTesting]);
  const edit = useCallback(() => {
    setNameError(null);
    invalidateTest();
    clearSaveNotice();
  }, [clearSaveNotice, invalidateTest, setNameError]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
      controller.current?.abort(new DOMException('Settings unmounted', 'AbortError'));
      if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
    };
  }, []);

  useEffect(() => {
    generation.current += 1;
    controller.current?.abort(new DOMException('Connection test superseded', 'AbortError'));
    controller.current = null;
  }, [draftScope]);

  const identity = () => {
    const current = useConnectionStore.getState();
    return JSON.stringify([
      current.activeProfileId,
      current.baseUrl,
      current.agentBaseUrl,
      current.token,
      current.agentToken,
    ]);
  };

  const runTest = async (kind: 'server' | 'agent') => {
    invalidateTest();
    const base = normalizeBaseUrl(kind === 'server' ? url : agentUrl);
    const error = base ? directTargetError(base) : BASE_URL_ERROR;
    if (!base || error) {
      if (kind === 'server') setUrlError(error);
      else setAgentUrlError(error);
      setResult({ ok: false, msg: error ?? BASE_URL_ERROR });
      return;
    }
    if (kind === 'server') setUrlError(null);
    else setAgentUrlError(null);
    const requestGeneration = generation.current;
    const requestController = new AbortController();
    const storedIdentity = identity();
    const canPublish = () =>
      mounted.current &&
      requestGeneration === generation.current &&
      !requestController.signal.aborted &&
      identity() === storedIdentity;
    controller.current = requestController;
    setTesting(kind);
    setResult(null);
    const started = performance.now();
    try {
      if (kind === 'server') {
        const { response, health } = await fetchHealthWithTimeout(`${base}/health`, {
          headers: tok.trim() ? { Authorization: `Bearer ${tok.trim()}` } : undefined,
          signal: requestController.signal,
        });
        if (!canPublish()) return;
        const degraded = response.status === 503 || health.status === 'degraded';
        setResult({
          ok: !degraded,
          msg: `${degraded ? 'Server reachable' : 'Connected'} in ${Math.round(performance.now() - started)}ms · bunqueue v${health.version}${degraded ? ' · degraded' : ''}`,
        });
      } else {
        const { response, value } = await fetchJsonWithTimeout(`${base}/control/status`, {
          headers: agentTok.trim() ? { Authorization: `Bearer ${agentTok.trim()}` } : undefined,
          signal: requestController.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          throw new Error('Malformed control agent response');
        }
        const status = value as { status?: unknown; storageMode?: unknown };
        if (!['running', 'stopped', 'starting', 'stopping'].includes(String(status.status))) {
          throw new Error('Malformed control agent response');
        }
        if (!canPublish()) return;
        setResult({
          ok: true,
          msg: `Agent connected in ${Math.round(performance.now() - started)}ms · server ${status.status}${status.storageMode ? ` · ${status.storageMode}` : ''}`,
        });
      }
    } catch (error) {
      if (canPublish()) setResult({ ok: false, msg: (error as Error).message });
    } finally {
      if (mounted.current && requestGeneration === generation.current) {
        controller.current = null;
        setTesting(null);
      }
    }
  };

  const save = () => {
    invalidateTest();
    const trimmedName = name.trim();
    const server = normalizeBaseUrl(url);
    const agent = normalizeBaseUrl(agentUrl);
    const serverError = server ? directTargetError(server) : BASE_URL_ERROR;
    const agentError = agent ? directTargetError(agent) : BASE_URL_ERROR;
    setNameError(trimmedName ? null : NAME_REQUIRED_ERROR);
    setUrlError(serverError);
    setAgentUrlError(agentError);
    if (!trimmedName || !server || !agent || serverError || agentError) return;
    const outcome = saveConnection({
      name: trimmedName,
      baseUrl: server,
      agentBaseUrl: agent,
      token: tok,
      agentToken: agentTok,
    });
    showSaveNotice({
      ok: outcome.persisted,
      msg: outcome.persisted
        ? 'Saved ✓'
        : `Saved for this session only — browser storage unavailable${outcome.error ? `: ${outcome.error}` : '.'}`,
    });
  };

  const confirmDiscardIfDirty = () =>
    !isDirty || window.confirm('Discard unsaved changes to this node?');

  const activateProfile = (id: string) => {
    if (id === activeProfileId) return;
    if (!confirmDiscardIfDirty()) return;
    activateStoredProfile(id);
  };

  const add = () => {
    if (profiles.length >= MAX_CONNECTION_PROFILES || !directBrokers) return;
    if (!confirmDiscardIfDirty()) return;
    edit();
    const outcome = addProfile({
      name: `Bunqueue ${profiles.length + 1}`,
      baseUrl: 'http://localhost:6790',
      agentBaseUrl: 'http://localhost:6800',
      token: '',
      agentToken: '',
    });
    if (!outcome.id) {
      showSaveNotice({ ok: false, msg: outcome.error ?? 'Could not add connection profile.' });
      return;
    }
    if (!outcome.persisted) {
      showSaveNotice(
        {
          ok: false,
          msg: `Added for this session only — browser storage unavailable${outcome.error ? `: ${outcome.error}` : '.'}`,
        },
        outcome.id
      );
    }
  };

  const remove = () => {
    const profile = profiles.find((candidate) => candidate.id === activeProfileId);
    if (!profile || profile.managed) return;
    if (!window.confirm(`Remove connection profile "${profile.name}"?`)) return;
    clearSaveNotice();
    removeProfile(profile.id);
  };

  return {
    profiles,
    activeProfileId,
    /** The server manages this node's URL (`DASHBOARD_BROKERS`). */
    managed: Boolean(activeProfile?.managed),
    /** False when the server only lets the browser connect to itself. */
    directBrokers,
    atProfileLimit: profiles.length >= MAX_CONNECTION_PROFILES,
    isDirty,
    activateProfile,
    name,
    setName,
    url,
    setUrl,
    agentUrl,
    setAgentUrl,
    tok,
    setTok,
    agentTok,
    setAgentTok,
    testing,
    result,
    nameError,
    urlError,
    agentUrlError,
    saveNotice,
    edit,
    save,
    add,
    remove,
    testServer: () => runTest('server'),
    testAgent: () => runTest('agent'),
  };
}
