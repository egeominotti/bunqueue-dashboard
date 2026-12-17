import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { BackupRepository } from '../src/features/backups/application/BackupRepository';
import { createBackupRunnerCoordinator } from '../src/features/backups/application/backupRunnerCoordinator';
import { loadBackupSnapshot } from '../src/features/backups/application/backupSnapshot';
import { BackupOperationsPanel } from '../src/features/backups/ui/BackupOperationsPanel';
import { ensureDom, settle } from './domSetup';

ensureDom();
const mounted = new Set<() => void>();
afterEach(() => {
  for (const unmount of mounted) unmount();
  mounted.clear();
});

const NOT_CONFIGURED =
  'S3 configuration invalid:\n  - S3_ACCESS_KEY_ID is required\n  - S3_SECRET_ACCESS_KEY is required\n  - S3_BUCKET is required';
const EXTERNAL =
  'Server lifecycle is disabled in external mode (BUNQUEUE_MANAGED=0); manage this broker with its external supervisor';

/** A repository whose status and list both fail with `message`, counting calls. */
function counting(message: string) {
  const calls = { status: 0, list: 0 };
  const repository: BackupRepository = {
    status: async () => {
      calls.status += 1;
      throw new Error(message);
    },
    list: async () => {
      calls.list += 1;
      throw new Error(message);
    },
    backupNow: async () => ({ success: true, message: 'ok' }),
    restore: async () => ({ success: true, message: 'ok' }),
    configure: async () => ({ configured: true, enabled: true }),
    restoreContext: async () => ({ serverStatus: 'running' }),
  };
  return { calls, repository };
}

describe('backup snapshot in a setup state', () => {
  test('does not list objects when the status already says S3 is not set up', async () => {
    const { calls, repository } = counting(NOT_CONFIGURED);
    const snapshot = await loadBackupSnapshot(
      repository,
      createBackupRunnerCoordinator(),
      new AbortController().signal
    );
    expect(calls).toEqual({ status: 1, list: 0 });
    expect(snapshot.errors).toEqual([NOT_CONFIGURED]);
    expect(snapshot.listFailed).toBe(true);
  });

  test('does not list objects in attach mode', async () => {
    const { calls, repository } = counting(EXTERNAL);
    await loadBackupSnapshot(
      repository,
      createBackupRunnerCoordinator(),
      new AbortController().signal
    );
    expect(calls).toEqual({ status: 1, list: 0 });
  });

  test('still lists objects after a real status failure', async () => {
    const { calls, repository } = counting('Access Denied');
    await loadBackupSnapshot(
      repository,
      createBackupRunnerCoordinator(),
      new AbortController().signal
    );
    expect(calls).toEqual({ status: 1, list: 1 });
  });
});

describe('backup panel polling in a setup state', () => {
  async function render(repository: BackupRepository, pollIntervalMs: number) {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    mounted.add(() => act(() => root.unmount()));
    act(() =>
      root.render(
        createElement(BackupOperationsPanel, {
          repository,
          environmentText: 'S3_BACKUP_ENABLED=false',
          pollIntervalMs,
        })
      )
    );
    await settle(5);
    return host;
  }

  test('stops polling a server without S3 settings until Refresh', async () => {
    const { calls, repository } = counting(NOT_CONFIGURED);
    const host = await render(repository, 20);
    await settle(120);
    expect(calls.status).toBe(1);
    expect(host.textContent).toContain('S3 backups are not set up on this server yet.');

    const refresh = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Refresh')
    );
    expect(refresh).toBeDefined();
    await act(async () => {
      refresh!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });
    await settle(10);
    expect(calls.status).toBe(2);
  });

  test('keeps polling after a real failure', async () => {
    const { calls, repository } = counting('Access Denied');
    await render(repository, 20);
    await settle(120);
    expect(calls.status).toBeGreaterThan(2);
  });
});
