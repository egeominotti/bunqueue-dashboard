import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { confirmAction } from '@/lib/governance';
import { usePolledData } from '@/lib/usePolledData';
import type {
  BackupOperationResult,
  BackupRepository,
  BackupRestoreContext,
  BackupStatus,
} from '../application/BackupRepository';
import { createBackupRunnerCoordinator } from '../application/backupRunnerCoordinator';
import { captureBackupRepository, loadBackupSnapshot } from '../application/backupSnapshot';
import { classifyBackupErrors } from '../domain/backupAvailability';
import { parseGeneratedEnvironment } from '../domain/environmentRecord';
import { bqBackupRepository } from '../infrastructure/bqBackupRepository';
import { BackupList } from './BackupList';
import { BackupSetupNotice } from './BackupSetupNotice';

/** Re-check a server in a setup state hourly; Refresh and Apply configuration check at once. */
const SETUP_STATE_POLL_MS = 60 * 60_000;

interface OperationScope {
  connectionIdentity: string;
  repository: BackupRepository;
}

interface OperationUiState {
  scope: OperationScope;
  busy: string;
  error: string;
  notice: string;
}

export function BackupOperationsPanel({
  environmentText,
  pollIntervalMs = 15_000,
  repository = bqBackupRepository,
}: {
  environmentText?: string;
  pollIntervalMs?: number;
  repository?: BackupRepository;
}) {
  // Same identity usePolledData uses: backups run through the agent, so an
  // agent-URL or profile switch must invalidate an in-flight operation too.
  const agentBaseUrl = useConnectionStore((state) => state.agentBaseUrl);
  const connectionIdentity = useConnectionStore((state) =>
    JSON.stringify([
      state.activeProfileId,
      state.baseUrl,
      state.agentBaseUrl,
      state.token,
      state.agentToken,
    ])
  );
  const mounted = useRef(true);
  const currentScope = useMemo<OperationScope>(
    () => ({ connectionIdentity, repository }),
    [connectionIdentity, repository]
  );
  const scopeRef = useRef<OperationScope>(currentScope);
  const locked = useRef(false);
  useLayoutEffect(() => {
    scopeRef.current = currentScope;
    locked.current = false;
  }, [currentScope]);
  const coordinator = useMemo(
    () => ({ scope: agentBaseUrl, runner: createBackupRunnerCoordinator() }),
    [agentBaseUrl]
  ).runner;
  // A server without S3 settings, or attach mode, changes only through Apply
  // configuration, a restart or a reload: stop re-checking it every few seconds.
  const [setupState, setSetupState] = useState(false);
  const snapshot = usePolledData(
    (signal) => loadBackupSnapshot(captureBackupRepository(repository), coordinator, signal),
    [repository, coordinator],
    { intervalMs: setupState ? SETUP_STATE_POLL_MS : pollIntervalMs }
  );
  const [ui, setUi] = useState<OperationUiState>(() => ({
    scope: currentScope,
    busy: '',
    error: '',
    notice: '',
  }));
  const busy = ui.scope === currentScope ? ui.busy : '';
  const error = ui.scope === currentScope ? ui.error : '';
  const notice = ui.scope === currentScope ? ui.notice : '';
  const patchUi = useCallback(
    (ownerScope: OperationScope, patch: Partial<Omit<OperationUiState, 'scope'>>) => {
      setUi((prev) => {
        const base =
          prev.scope === ownerScope ? prev : { scope: ownerScope, busy: '', error: '', notice: '' };
        return { ...base, ...patch };
      });
    },
    []
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { refetch: refetchSnapshot } = snapshot;
  const run = useCallback(
    async (
      label: string,
      operation: (owner: BackupRepository) => Promise<BackupOperationResult | unknown>
    ) => {
      if (locked.current) return;
      const ownerScope = scopeRef.current;
      locked.current = true;
      patchUi(ownerScope, { busy: label, error: '', notice: '' });
      try {
        const owner = captureBackupRepository(repository);
        const result = await coordinator.run(async () => {
          if (!scopeIsCurrent(ownerScope, scopeRef, mounted)) {
            throw new Error('Backup operation scope changed before admission.');
          }
          return operation(owner);
        });
        if (!scopeIsCurrent(ownerScope, scopeRef, mounted)) return;
        const message = (result as BackupOperationResult | undefined)?.message;
        patchUi(ownerScope, { notice: message ?? `${label} completed.` });
        await refetchSnapshot();
      } catch (caught) {
        if (scopeIsCurrent(ownerScope, scopeRef, mounted)) {
          patchUi(ownerScope, {
            error: caught instanceof Error ? caught.message : String(caught),
          });
        }
      } finally {
        if (scopeIsCurrent(ownerScope, scopeRef, mounted)) {
          locked.current = false;
          patchUi(ownerScope, { busy: '' });
        }
      }
    },
    [coordinator, patchUi, repository, refetchSnapshot]
  );
  const apply = () => {
    if (!environmentText) return;
    if (!confirmAction('Apply this S3 configuration to the managed server? A restart is required.'))
      return;
    void run('Configuration', (owner) =>
      owner.configure(parseGeneratedEnvironment(environmentText))
    );
  };
  const backup = () => {
    if (!confirmAction('Create a transactionally consistent S3 backup now?')) return;
    void run('Backup', (owner) => owner.backupNow());
  };
  const contextRef = useRef<BackupRestoreContext | undefined>(snapshot.data?.context);
  useLayoutEffect(() => {
    contextRef.current = snapshot.data?.context;
  }, [snapshot.data?.context]);
  const restore = useCallback(
    (key: string) => {
      const ctx = contextRef.current;
      const database = ctx?.database;
      if (!database || ctx?.serverStatus !== 'stopped') return;
      if (window.prompt(`Type RESTORE to replace ${database.path} with ${key}`) !== 'RESTORE') {
        return;
      }
      void run('Restore', (owner) => owner.restore(key, database));
    },
    [run]
  );
  const data = snapshot.data;
  const backups = useMemo(() => data?.backups ?? [], [data?.backups]);
  const availability = useMemo(() => classifyBackupErrors(data?.errors ?? []), [data?.errors]);
  if (setupState !== (availability !== null)) setSetupState(availability !== null);
  return (
    <section className="mt-6 overflow-hidden rounded-lg border border-line bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-fg">Live backup operations</h2>
          <p className="mt-1 text-xs text-faint">
            Official Bunqueue backup CLI, executed by the local control agent.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!environmentText || Boolean(busy) || availability?.kind === 'external'}
            onClick={apply}
            className="rounded-md border border-line px-3 py-2 text-xs text-muted disabled:opacity-40"
          >
            Apply configuration
          </button>
          <button
            type="button"
            disabled={Boolean(busy) || availability !== null}
            title={availability ? 'Set up S3 on a managed Bunqueue first' : undefined}
            onClick={backup}
            className="rounded-md bg-accent px-3 py-2 text-xs font-medium text-accent-fg disabled:opacity-40"
          >
            {busy === 'Backup' ? 'Backing up…' : 'Backup now'}
          </button>
          <button
            type="button"
            disabled={Boolean(busy) || snapshot.loading}
            onClick={() => void snapshot.refetch()}
            className="rounded-md border border-line px-3 py-2 text-xs text-muted disabled:opacity-40"
          >
            Refresh
          </button>
        </div>
      </header>
      {data?.status && <BackupStatusStrip status={data.status} context={data.context} />}
      {availability && !error ? (
        <BackupSetupNotice availability={availability} />
      ) : error || data?.errors.length ? (
        <div role="alert" className="border-b border-line px-4 py-3 text-xs text-danger">
          {error || data?.errors.join(' · ')}
        </div>
      ) : null}
      {notice && (
        <div role="status" className="border-b border-line px-4 py-3 text-xs text-success">
          {notice}
        </div>
      )}
      {availability ? null : (
        <BackupList
          rows={backups}
          canRestore={data?.context?.serverStatus === 'stopped' && Boolean(data.context.database)}
          busy={Boolean(busy)}
          onRestore={restore}
          scopeKey={connectionIdentity}
          state={
            !data ? (snapshot.loading ? 'loading' : 'failed') : data.listFailed ? 'failed' : 'ready'
          }
        />
      )}
    </section>
  );
}

function BackupStatusStrip({
  status,
  context,
}: {
  status: BackupStatus;
  context?: BackupRestoreContext;
}) {
  const values = [
    ['Scheduler', status.enabled ? 'Enabled after restart' : 'Disabled'],
    ['Bucket', status.bucket || '—'],
    ['Endpoint', status.endpoint],
    ['Retention', status.retention],
    ['Server', context?.serverStatus ?? 'Unknown'],
  ];
  return (
    <dl className="grid border-b border-line sm:grid-cols-2 xl:grid-cols-5">
      {values.map(([label, value]) => (
        <div
          key={label}
          className="border-b border-line px-4 py-3 last:border-b-0 xl:border-r xl:border-b-0"
        >
          <dt className="text-[0.714rem] uppercase tracking-wider text-faint">{label}</dt>
          <dd className="mt-1 truncate text-xs text-fg" title={value}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function scopeIsCurrent(
  owner: OperationScope | null,
  scope: { current: OperationScope | null },
  mounted: { current: boolean }
): boolean {
  return mounted.current && owner !== null && scope.current === owner;
}
