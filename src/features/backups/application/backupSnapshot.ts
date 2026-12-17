import { classifyBackupErrors } from '../domain/backupAvailability';
import { parseBackupList, parseBackupStatus } from '../domain/backupData';
import type { BackupRepository, BackupRestoreContext, BackupStatus } from './BackupRepository';
import type { BackupRunnerCoordinator } from './backupRunnerCoordinator';

export interface BackupSnapshot {
  status?: BackupStatus;
  backups: Awaited<ReturnType<BackupRepository['list']>>['data'];
  context?: BackupRestoreContext;
  errors: string[];
  /** The object listing failed: an empty `backups` then means unknown, not empty. */
  listFailed: boolean;
}

export function captureBackupRepository(repository: BackupRepository): BackupRepository {
  return repository.capture?.() ?? repository;
}

export async function loadBackupSnapshot(
  repository: BackupRepository,
  coordinator: BackupRunnerCoordinator,
  signal: AbortSignal
): Promise<BackupSnapshot> {
  // The restore context uses independent control/database endpoints. Start it
  // beside the serial status/list pair without holding the runner afterwards.
  const runnerSnapshot = await coordinator.run(async () => {
    signal.throwIfAborted();
    const context = settle(() => repository.restoreContext(signal));
    const status = await settle(() =>
      repository.status(signal).then((result) => parseBackupStatus(result.data))
    );
    if (signal.aborted) {
      void context;
      signal.throwIfAborted();
    }
    // No S3 settings, or attach mode: the listing would fail the same way, so
    // skip a second request that the browser would also log as an error.
    const list = isSetupState(status)
      ? status
      : await settle(() => repository.list(signal).then((result) => parseBackupList(result.data)));
    return { context, list, status };
  }, signal);
  const { list, status } = runnerSnapshot;
  const context = await runnerSnapshot.context;
  const errors = Array.from(
    new Set(
      [status, list, context]
        .filter((item): item is PromiseRejectedResult => item.status === 'rejected')
        .map((item) => reasonText(item.reason))
    )
  );
  return {
    status: status.status === 'fulfilled' ? status.value : undefined,
    backups: list.status === 'fulfilled' ? list.value : [],
    context: context.status === 'fulfilled' ? context.value : undefined,
    errors,
    listFailed: list.status === 'rejected',
  };
}

function isSetupState(result: PromiseSettledResult<unknown>): result is PromiseRejectedResult {
  return result.status === 'rejected' && classifyBackupErrors([reasonText(result.reason)]) !== null;
}

function reasonText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

async function settle<T>(operation: () => Promise<T>): Promise<PromiseSettledResult<T>> {
  try {
    return { status: 'fulfilled', value: await operation() };
  } catch (reason) {
    return { status: 'rejected', reason };
  }
}
