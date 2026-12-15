import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  currentControlConnectionEpoch,
  useControlConnectionEpoch,
} from '@/lib/controlConnectionEpoch';
import { useControlActionGuard } from '@/lib/useControlActionGuard';

export interface WorkflowCommandOptions {
  operationGroup: string;
  scopeKey: unknown;
  onApplied?: () => void | Promise<void>;
  onSucceeded?: (label: string, value: unknown) => void;
}

interface WorkflowCommandReceipt {
  label: string;
  value: unknown;
}

interface WorkflowCommandState {
  connectionEpoch: number;
  scope: unknown;
  busy: string;
  error: string;
  receipt: WorkflowCommandReceipt | null;
}

export function useWorkflowCommand(options: WorkflowCommandOptions) {
  const connectionEpoch = useControlConnectionEpoch();
  const persistentLockKey = `workflow-command:${options.operationGroup}`;
  const actionGuard = useControlActionGuard(persistentLockKey);
  const scopeKey = useMemo(
    () => ({ local: options.scopeKey, connectionEpoch }),
    [connectionEpoch, options.scopeKey]
  );
  const [scopeTrack, setScopeTrack] = useState(() => ({ scopeKey, version: 0 }));
  const currentVersion = Object.is(scopeTrack.scopeKey, scopeKey)
    ? scopeTrack.version
    : scopeTrack.version + 1;
  if (!Object.is(scopeTrack.scopeKey, scopeKey)) {
    setScopeTrack({ scopeKey, version: currentVersion });
  }

  const optionsRef = useRef(options);
  const actionGuardRef = useRef(actionGuard);
  const locked = useRef<{ token: symbol; connectionEpoch: number } | null>(null);
  const mounted = useRef(true);
  const version = useRef(0);

  useLayoutEffect(() => {
    optionsRef.current = options;
    actionGuardRef.current = actionGuard;
    version.current = currentVersion;
    if (locked.current && locked.current.connectionEpoch !== connectionEpoch) {
      locked.current = null;
    }
  }, [actionGuard, connectionEpoch, currentVersion, options]);

  const [state, setState] = useState<WorkflowCommandState>(() =>
    idleState(scopeKey, connectionEpoch)
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      version.current += 1;
      locked.current = null;
    };
  }, []);

  const run = useCallback(
    async (label: string, command: () => Promise<unknown>) => {
      const sameConnection = (runConnectionEpoch: number) =>
        mounted.current && runConnectionEpoch === currentControlConnectionEpoch();
      const sameScope = (runVersion: number, runConnectionEpoch: number) =>
        sameConnection(runConnectionEpoch) && runVersion === version.current;
      if (
        locked.current?.connectionEpoch === connectionEpoch ||
        connectionEpoch !== currentControlConnectionEpoch()
      ) {
        return;
      }
      const persistentLease = actionGuardRef.current.begin(persistentLockKey);
      if (!persistentLease) return;
      const lock = Symbol('workflow-command');
      locked.current = { token: lock, connectionEpoch };
      const runVersion = currentVersion;
      const runConnectionEpoch = connectionEpoch;
      const { onApplied, onSucceeded } = optionsRef.current;
      try {
        setState({ connectionEpoch, scope: scopeKey, busy: label, error: '', receipt: null });
        const value = await command();
        if (!sameConnection(runConnectionEpoch)) return;
        if (sameScope(runVersion, runConnectionEpoch)) {
          setState({
            connectionEpoch,
            scope: scopeKey,
            busy: label,
            error: '',
            receipt: { label, value },
          });
          try {
            onSucceeded?.(label, value);
          } catch {
            // Presentation feedback must never turn an applied engine command into a failure.
          }
        }
        try {
          await onApplied?.();
        } catch (caught) {
          if (sameScope(runVersion, runConnectionEpoch)) {
            setState((currentState) => ({
              ...currentState,
              error: `Command succeeded; refresh failed: ${message(caught)}`,
            }));
          }
        }
      } catch (caught) {
        if (sameScope(runVersion, runConnectionEpoch)) {
          setState({
            connectionEpoch,
            scope: scopeKey,
            busy: label,
            error: message(caught),
            receipt: null,
          });
        }
      } finally {
        persistentLease.finish();
        if (locked.current?.token === lock) {
          locked.current = null;
          if (mounted.current && runConnectionEpoch === currentControlConnectionEpoch()) {
            setState((currentState) => ({ ...currentState, busy: '' }));
          }
        }
      }
    },
    [connectionEpoch, currentVersion, persistentLockKey, scopeKey]
  );

  const clearResult = useCallback(
    () => setState((currentState) => ({ ...currentState, receipt: null })),
    []
  );

  const clearError = useCallback(
    () =>
      setState((currentState) =>
        currentState.error ? { ...currentState, error: '' } : currentState
      ),
    []
  );

  const visible = Object.is(state.scope, scopeKey) ? state : idleState(scopeKey, connectionEpoch);
  const busy = state.connectionEpoch === connectionEpoch ? state.busy : '';
  const error = visible.error;
  const result = visible.receipt?.value;
  const succeeded = visible.receipt?.label ?? '';

  return useMemo(
    () => ({ busy, error, result, succeeded, run, clearResult, clearError }),
    [busy, error, result, succeeded, run, clearResult, clearError]
  );
}

function idleState(scope: unknown, connectionEpoch: number): WorkflowCommandState {
  return { connectionEpoch, scope, busy: '', error: '', receipt: null };
}

function message(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}
