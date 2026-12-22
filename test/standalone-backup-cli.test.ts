import { describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { backupProcessSpawnArgs } from '../agent/backup/processExecutor';
import { parseServeCli } from '../scripts/serveCli';

describe('standalone backup CLI submode', () => {
  test('parseServeCli routes --bq-cli to bunqueue-cli with forwarded arguments', () => {
    const action = parseServeCli(['--bq-cli', '--json', 'backup', 'status']);
    expect(action).toEqual({
      mode: 'bunqueue-cli',
      args: ['--json', 'backup', 'status'],
    });
  });

  test('backupProcessSpawnArgs selects self --bq-cli when compiled and bun CLI in source mode', () => {
    expect(
      backupProcessSpawnArgs({
        compiled: true,
        execPath: '/opt/bunqueue-dashboard',
        bunPath: null,
        cliPath: '/unused/cli.js',
        operation: 'restore',
        key: 'backups/snap.db.gz',
      })
    ).toEqual([
      '/opt/bunqueue-dashboard',
      '--bq-cli',
      '--json',
      'backup',
      'restore',
      '--force',
      '--',
      'backups/snap.db.gz',
    ]);

    expect(
      backupProcessSpawnArgs({
        compiled: false,
        execPath: '/usr/local/bin/bun',
        bunPath: '/usr/local/bin/bun',
        cliPath: '/repo/node_modules/bunqueue/dist/cli/index.js',
        operation: 'status',
      })
    ).toEqual([
      '/usr/local/bin/bun',
      '/repo/node_modules/bunqueue/dist/cli/index.js',
      '--json',
      'backup',
      'status',
    ]);
  });

  test('serve.ts --bq-cli executes the pinned bunqueue backup CLI in an isolated subprocess', async () => {
    const scratch = await mkdtemp(join(tmpdir(), 'bq-standalone-backup-cli-'));
    try {
      const child = Bun.spawn(
        [
          process.execPath,
          resolve(import.meta.dir, '../scripts/serve.ts'),
          '--bq-cli',
          '--json',
          'backup',
          'status',
        ],
        {
          cwd: scratch,
          env: {
            PATH: process.env.PATH ?? '',
            BUNQUEUE_DATA_PATH: join(scratch, 'bunq.db'),
            NO_COLOR: '1',
          },
          stdout: 'pipe',
          stderr: 'pipe',
        }
      );
      const [stdout, stderr] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      const parsed = JSON.parse(stdout.trim() || stderr.trim()) as {
        success?: boolean;
        message?: string;
      };
      expect(typeof parsed.success).toBe('boolean');
      expect(typeof parsed.message).toBe('string');
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  });
});
