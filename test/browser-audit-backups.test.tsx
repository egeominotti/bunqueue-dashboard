import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BackupRepository } from '../src/features/backups/application/BackupRepository';
import { createBackupRunnerCoordinator } from '../src/features/backups/application/backupRunnerCoordinator';
import { loadBackupSnapshot } from '../src/features/backups/application/backupSnapshot';
import { BackupList } from '../src/features/backups/ui/BackupList';

// What the control agent answers when the server has no S3 credentials.
const INVALID = 'S3 configuration invalid:\n  - S3_BUCKET is required';

function repository(list: BackupRepository['list'], statusError = INVALID): BackupRepository {
  return {
    restoreContext: async () => ({ serverStatus: 'running', database: null }),
    status: async () => {
      throw new Error(statusError);
    },
    list,
    backupNow: async () => ({ success: true, message: 'ok' }),
    restore: async () => ({ success: true, message: 'ok' }),
    configure: async () => ({ configured: true, enabled: false }),
  };
}

const listText = (state?: 'loading' | 'failed' | 'ready') =>
  renderToStaticMarkup(
    createElement(BackupList, {
      rows: [],
      canRestore: false,
      busy: false,
      onRestore: () => {},
      state,
    })
  );

describe('backup object list', () => {
  test('a failed listing is recorded as failed, not as an empty bucket', async () => {
    const snapshot = await loadBackupSnapshot(
      repository(async () => {
        throw new Error(INVALID);
      }),
      createBackupRunnerCoordinator(),
      new AbortController().signal
    );
    expect(snapshot.listFailed).toBe(true);
    expect(snapshot.backups).toEqual([]);
    expect(snapshot.errors).toEqual([INVALID]);
  });

  test('a listing that succeeds with no objects stays an empty bucket', async () => {
    const snapshot = await loadBackupSnapshot(
      // A status failure that is not a setup state, so the listing still runs.
      repository(async () => ({ success: true, message: 'ok', data: [] }), 'Access Denied'),
      createBackupRunnerCoordinator(),
      new AbortController().signal
    );
    expect(snapshot.listFailed).toBe(false);
  });

  test('the list only claims "no objects" after a successful listing', () => {
    expect(listText('failed')).toContain('could not be listed');
    expect(listText('failed')).not.toContain('No backup objects returned');
    expect(listText('loading')).toContain('Loading backup objects');
    expect(listText('ready')).toContain('No backup objects returned');
    expect(listText()).toContain('No backup objects returned');
  });
});
