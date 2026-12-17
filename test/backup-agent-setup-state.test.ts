import { describe, expect, test } from 'bun:test';
import { routeBackupRequest } from '../agent/backup/routes';
import type { BackupOperation, BackupRunnerPort } from '../agent/backup/runner';
import type { DbStats, ServerConfig } from '../agent/manager';

const config: ServerConfig = {
  command: 'bunqueue',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: '/tmp/dashboard-backup.db',
  extraEnv: { S3_BACKUP_ENABLED: 'false' },
};
const database: DbStats = {
  path: config.dataPath,
  exists: true,
  size: 100,
  walSize: 0,
  shmSize: 0,
  totalSize: 100,
  mtimeMs: 1,
};

// What the Bunqueue backup CLI reports for a server with no S3 settings.
const NOT_CONFIGURED =
  'S3 configuration invalid:\n  - S3_ACCESS_KEY_ID is required\n  - S3_SECRET_ACCESS_KEY is required\n  - S3_BUCKET is required';

function failingRunner(message: string): BackupRunnerPort {
  return {
    execute: async (_config, _operation: BackupOperation) => {
      throw new Error(message);
    },
    close: async () => undefined,
  };
}

function route(path: string, method: string, runner: BackupRunnerPort) {
  const request = new Request(`http://agent${path}?target=%2Fapi`, { method });
  return routeBackupRequest(request, path, method, config, true, database, runner);
}

describe('backup status on a server without S3 settings', () => {
  test('status and list report the setup state as a 200 envelope, not a client error', async () => {
    for (const path of ['/backup/status', '/backup/list']) {
      const response = await route(path, 'GET', failingRunner(NOT_CONFIGURED));
      expect(response).toEqual({ status: 200, body: { ok: false, error: NOT_CONFIGURED } });
    }
  });

  test('Backup now still fails as an error', async () => {
    await expect(route('/backup/now', 'POST', failingRunner(NOT_CONFIGURED))).rejects.toThrow(
      'S3 configuration invalid'
    );
  });

  test('other S3 configuration errors and real failures still throw', async () => {
    const invalidRegion = 'S3 configuration invalid:\n  - S3_REGION must be a region';
    await expect(route('/backup/status', 'GET', failingRunner(invalidRegion))).rejects.toThrow(
      'S3_REGION must be a region'
    );
    await expect(route('/backup/list', 'GET', failingRunner('Access Denied'))).rejects.toThrow(
      'Access Denied'
    );
  });
});
