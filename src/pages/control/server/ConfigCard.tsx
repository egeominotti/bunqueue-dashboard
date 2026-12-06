import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { IconRefresh } from '@/components/ui/icons';
import { bq } from '@/lib/bq';
import type { ServerConfig, ServerStatus } from '@/lib/bqTypes';
import { confirmAction } from '@/lib/governance';
import { useControlActionGuard } from '@/lib/useControlActionGuard';
import {
  adoptConfig,
  changedConfigFields,
  configDraftError,
  type ConfigEditor,
  type ConfigSaveFence,
  createConfigSaveFence,
  parseConfigSaveResponse,
  parsePortDraft,
  sameConfig,
  shouldIgnoreStatusBehindSave,
  validConfigRevision,
} from './configEditor';
import { ConfigFormFields } from './ConfigFormFields';

interface ConfigCardState {
  scope: string;
  editor: ConfigEditor | null;
  nextEditorId: number;
  fence: ConfigSaveFence | null;
  dirty: boolean;
  saved: boolean;
  operation: 'save' | 'restart' | null;
  conflict: boolean;
  err: string | null;
}

const EMPTY_STATE: Omit<ConfigCardState, 'scope' | 'nextEditorId'> = {
  editor: null,
  fence: null,
  dirty: false,
  saved: false,
  operation: null,
  conflict: false,
  err: null,
};

function adoptIntoState(
  prev: ConfigCardState,
  config: ServerConfig,
  revision: number | undefined,
  scope: string,
  extra?: Partial<ConfigCardState>
): ConfigCardState {
  const nextId = prev.nextEditorId + 1;
  return {
    ...prev,
    editor: adoptConfig(config, revision, scope, nextId),
    nextEditorId: nextId,
    dirty: false,
    ...extra,
  };
}

function reconcileConfigState(
  state: ConfigCardState,
  scopeKey: string,
  status: ServerStatus | null,
  statusRequestId: number | undefined
): ConfigCardState {
  const base =
    state.scope === scopeKey
      ? state
      : { ...EMPTY_STATE, scope: scopeKey, nextEditorId: state.nextEditorId };
  if (!status?.config || base.dirty) return base;
  const nextRevision = validConfigRevision(status.configRevision);
  if (
    base.fence &&
    shouldIgnoreStatusBehindSave(base.fence, status.config, nextRevision, statusRequestId)
  ) {
    return base;
  }
  if (
    base.editor?.scope === scopeKey &&
    base.editor.revision === nextRevision &&
    sameConfig(base.editor.baseline, status.config)
  ) {
    return base.fence === null && !base.conflict ? base : { ...base, fence: null, conflict: false };
  }
  return adoptIntoState(base, status.config, nextRevision, scopeKey, {
    fence: null,
    conflict: false,
  });
}

export function ConfigCard({
  status,
  onSaved,
  running,
  statusRequestId,
  getStatusRequestSequence,
  transitioning,
  stale = false,
}: {
  status: ServerStatus | null;
  onSaved: () => void | Promise<void>;
  running: boolean;
  statusRequestId?: number;
  getStatusRequestSequence?: () => number;
  transitioning: boolean;
  stale?: boolean;
}) {
  const actionGuard = useControlActionGuard('server-config');
  const { scopeKey } = actionGuard;
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<ConfigCardState>(() =>
    reconcileConfigState(
      { ...EMPTY_STATE, scope: scopeKey, nextEditorId: 0 },
      scopeKey,
      status,
      statusRequestId
    )
  );
  const current = reconcileConfigState(state, scopeKey, status, statusRequestId);
  if (current !== state) setState(current);
  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
      savedTimer.current = null;
    },
    [scopeKey]
  );

  const currentEditor = current.editor;
  const value = currentEditor?.value ?? status?.config ?? null;
  if (!value) return <Card>Loading…</Card>;
  const statusRevision = validConfigRevision(status?.configRevision);
  const { saved, operation, conflict, err } = current;
  const patchState = (patch: Partial<ConfigCardState>) =>
    setState((prev) => ({ ...prev, ...patch }));

  const editDraft = (update: (base: ConfigEditor) => ConfigEditor) => {
    setState((prev) => {
      const base =
        prev.editor ?? adoptConfig(value, statusRevision, scopeKey, prev.nextEditorId + 1);
      return {
        ...prev,
        editor: update(base),
        nextEditorId: Math.max(prev.nextEditorId, base.id),
        dirty: true,
        saved: false,
        conflict: false,
      };
    });
  };

  const set = (patch: Partial<ServerConfig>) =>
    editDraft((base) => ({ ...base, value: { ...base.value, ...patch } }));
  const setPort = (field: 'httpPort' | 'tcpPort', text: string) =>
    editDraft((base) => ({
      ...base,
      ...(field === 'httpPort' ? { httpPortText: text } : { tcpPortText: text }),
      value: { ...base.value, [field]: parsePortDraft(text) },
    }));

  const changed = changedConfigFields(status?.runningConfig ?? null, value);
  const pending = running && changed.length > 0;
  const busy = transitioning || stale || operation !== null;

  const flashSaved = () => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
    setState((prev) => (prev.scope === scopeKey ? { ...prev, saved: true } : prev));
    savedTimer.current = setTimeout(() => {
      savedTimer.current = null;
      setState((prev) => (prev.scope === scopeKey ? { ...prev, saved: false } : prev));
    }, 2000);
  };
  const persist = async (restart: boolean) => {
    const lease = actionGuard.begin(['config', 'lifecycle']);
    if (!lease) return;
    const invalid = configDraftError(value);
    if (invalid) {
      lease.finish();
      return patchState({ err: invalid });
    }
    const baseline = currentEditor?.baseline ?? status?.config;
    const expectedRevision = currentEditor?.revision ?? statusRevision;
    if (
      expectedRevision === undefined &&
      baseline &&
      status?.config &&
      !sameConfig(baseline, status.config)
    ) {
      lease.finish();
      return patchState({
        conflict: true,
        err: 'Configuration changed elsewhere; reload the latest values before saving.',
      });
    }
    patchState({ err: null, conflict: false, operation: restart ? 'restart' : 'save' });
    let configPersisted = false;
    try {
      const response = await bq.control.setConfig(value, expectedRevision);
      if (!lease.isCurrent()) return;
      const { config: next, revision } = parseConfigSaveResponse(response);
      const fence = createConfigSaveFence(
        next,
        revision,
        status?.config ?? null,
        statusRevision,
        getStatusRequestSequence?.()
      );
      setState((prev) => adoptIntoState(prev, next, revision, scopeKey, { fence }));
      configPersisted = true;
      if (restart) await bq.control.restart();
      if (!lease.isCurrent()) return;
      flashSaved();
      await onSaved();
    } catch (e) {
      if (!lease.isCurrent()) return;
      const message = (e as Error).message;
      const isConflict = message.startsWith('Configuration changed since revision');
      setState((prev) => ({ ...prev, conflict: isConflict || prev.conflict, err: message }));
      if (configPersisted) void Promise.resolve(onSaved()).catch(() => {});
    } finally {
      if (lease.finish()) patchState({ operation: null });
    }
  };

  const saveAndRestart = () => {
    const invalid = configDraftError(value);
    if (invalid) return patchState({ err: invalid });
    const what = changed.length > 0 ? ` Changed: ${changed.join(', ')}.` : '';
    if (!confirmAction(`Save configuration and restart the server to apply it?${what}`)) return;
    return persist(true);
  };

  const reloadLatest = () => {
    const latest = status?.config;
    if (!latest) return;
    setState((prev) =>
      adoptIntoState(prev, latest, statusRevision, scopeKey, {
        fence: null,
        conflict: false,
        err: null,
      })
    );
  };

  return (
    <Card>
      <CardHeader title="Configuration" />
      <p className="mb-3 text-xs text-muted">
        {running
          ? 'Ports and data path apply on the next restart — edit freely, then restart.'
          : 'Edit and save; the config is used the next time the server starts.'}
      </p>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void persist(false);
        }}
      >
        <ConfigFormFields
          value={value}
          httpPortText={currentEditor?.httpPortText ?? String(value.httpPort)}
          tcpPortText={currentEditor?.tcpPortText ?? String(value.tcpPort)}
          envKey={currentEditor?.id ?? 'initial'}
          busy={busy}
          onPatch={set}
          onPortChange={setPort}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="accent" size="sm" disabled={busy}>
            Save config
          </Button>
          {running && (
            <Button variant="warning" size="sm" disabled={busy} onClick={saveAndRestart}>
              <IconRefresh className="size-3.5" /> Save & restart
            </Button>
          )}
          {pending && !saved && (
            <span className="text-xs text-warning">Restart to apply changes</span>
          )}
          {saved && <span className="text-xs text-success">Saved</span>}
          {conflict && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={reloadLatest}>
              Reload latest
            </Button>
          )}
          {err && <span className="text-xs text-danger">{err}</span>}
        </div>
      </form>
    </Card>
  );
}
