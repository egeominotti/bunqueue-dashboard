import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { routeBackupRequest } from '../agent/backup/routes';
import type { BackupRunnerPort } from '../agent/backup/runner';
import { databaseStats } from '../agent/manager/storage';
import type { DbStats } from '../src/lib/bqTypes';
import { StoragePanel } from '../src/pages/control/server/StoragePanel';

const HOUR = 3_600_000;
const directories: string[] = [];

/** A live WAL database whose main file was last checkpointed an hour ago. */
function busyDatabase() {
  const directory = mkdtempSync(join(tmpdir(), 'bq-last-write-'));
  directories.push(directory);
  const path = join(directory, 'bunq.db');
  const connection = new Database(path, { create: true });
  connection.run('PRAGMA journal_mode = WAL');
  connection.run('CREATE TABLE jobs (id INTEGER)');
  connection.run('PRAGMA wal_checkpoint(TRUNCATE)');
  const checkpoint = new Date(Date.now() - HOUR);
  utimesSync(path, checkpoint, checkpoint);
  return { path, connection };
}

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe('last write of a SQLite database', () => {
  test('follows the WAL, where a busy broker writes between checkpoints', async () => {
    const { path, connection } = busyDatabase();
    connection.run('INSERT INTO jobs VALUES (1)');
    const stats = await databaseStats(path);
    connection.close();

    expect(stats.walSize).toBeGreaterThan(0);
    expect(Date.now() - (stats.lastWriteMs ?? 0)).toBeLessThan(HOUR / 2);
    // The restore guard compares this one, so it keeps meaning the main file.
    expect(Date.now() - (stats.mtimeMs ?? 0)).toBeGreaterThan(HOUR / 2);
  });

  test('ignores an empty WAL, which opening the database creates without a write', async () => {
    const { path, connection } = busyDatabase();
    const stats = await databaseStats(path);
    expect(statSync(`${path}-wal`).size).toBe(0);
    connection.close();
    expect(stats.lastWriteMs).toBe(stats.mtimeMs);
  });

  test('is unknown for a database that does not exist', async () => {
    expect((await databaseStats('/nonexistent/bunq.db')).lastWriteMs).toBeNull();
  });
});

describe('Storage panel', () => {
  const now = Date.now();
  const db: DbStats = {
    path: './data/bunq.db',
    exists: true,
    size: 1,
    walSize: 1,
    shmSize: 0,
    totalSize: 2,
    mtimeMs: now - 2 * HOUR,
  };
  const render = (value: DbStats) =>
    renderToStaticMarkup(createElement(StoragePanel, { db: value }));

  test('shows the last write, not the last checkpoint', () => {
    expect(render({ ...db, lastWriteMs: now - 5_000 })).toContain('written 5s ago');
  });

  test('falls back to the main file for an agent that does not report it', () => {
    expect(render(db)).toContain('written 2h ago');
  });
});

test('restore accepts the reported snapshot and does not compare the last write', async () => {
  const { path, connection } = busyDatabase();
  connection.close();
  const current = await databaseStats(path);
  const calls: string[] = [];
  const runner: BackupRunnerPort = {
    execute: async (_config, operation) => {
      calls.push(operation);
      return { success: true, message: 'restored' };
    },
    close: async () => undefined,
  };
  const response = await routeBackupRequest(
    new Request('http://agent/backup/restore?target=%2Fapi', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        key: 'backups/one.db',
        database: { ...current, lastWriteMs: 1 },
      }),
    }),
    '/backup/restore',
    'POST',
    { command: 'bunqueue', httpPort: 6790, tcpPort: 6789, dataPath: path, extraEnv: {} },
    false,
    current,
    runner
  );
  expect(response?.status).toBe(200);
  expect(calls).toEqual(['restore']);
});
