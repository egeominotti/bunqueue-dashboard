import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeBackupProcess } from '../agent/backup/processExecutor';
import { BunqueueBackupRunner } from '../agent/backup/runner';
import { executeBackupWorker } from '../agent/backup/workerExecutor';
import { dbExportCsv, dbQuery, dbRows, dbTables } from '../agent/db';
import { openDb } from '../agent/db/core';
import type { ServerConfig } from '../agent/manager';
import { FileConfigStore } from '../agent/manager/configStore';
import { ProcessLogs } from '../agent/manager/logs';
import { readCachedCaPem } from '../agent/server/controlStatus';
import { jsonSafeWorkflowValue } from '../agent/workflow/codec';
import { openWorkflowDatabase } from '../agent/workflow/sqlite';

const tempPaths: string[] = [];
const tempDirs: string[] = [];
const BASE_CFG: ServerConfig = {
  command: 'bunqueue',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: '/tmp/batch-c-unused.db',
  extraEnv: {},
};

function makeDb(init?: (db: Database) => void): string {
  const path = `/tmp/bq-batch-c2-${process.pid}-${crypto.randomUUID()}.db`;
  tempPaths.push(path);
  const db = new Database(path);
  init?.(db);
  db.close();
  return path;
}

afterEach(() => {
  for (const file of tempPaths.splice(0)) {
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${file}${suffix}`, { force: true });
  }
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('Batch C — SQLite, workflow, backup, and manager fixes', () => {
  test('3: dbQuery supports PRAGMA journal_mode, translates write PRAGMA errors, and sanitizes per row', () => {
    const dbPath = makeDb((db) => {
      db.run('CREATE TABLE items (id TEXT, big TEXT)');
      db.query('INSERT INTO items VALUES (?, ?)').run('a', 'Z'.repeat(5000));
    });
    const pragma = dbQuery(dbPath, 'PRAGMA journal_mode');
    expect(pragma.columns).toEqual(['journal_mode']);
    expect(pragma.rowCount).toBe(1);
    expect(() => dbQuery(dbPath, 'PRAGMA journal_mode = WAL')).toThrow('Connection is read-only');
    const row = dbQuery(dbPath, 'SELECT id, big FROM items');
    expect(String(row.rows[0][1]).length).toBe(2001);
    expect(String(row.rows[0][1]).endsWith('…')).toBe(true);
  });

  test('7: openDb and openWorkflowDatabase configure PRAGMA busy_timeout = 2000', () => {
    const dbPath = makeDb((db) => db.run('CREATE TABLE t (x INT)'));
    for (const db of [openDb(dbPath), openWorkflowDatabase(dbPath)]) {
      try {
        expect((db.query('PRAGMA busy_timeout').get() as { timeout: number }).timeout).toBe(2000);
      } finally {
        db.close();
      }
    }
  });

  test('10: backup runner/worker handle sync throws & null replies; process executor falls back to execPath', async () => {
    let calls = 0;
    const runner = new BunqueueBackupRunner(60_000, () => {
      calls += 1;
      if (calls === 1) throw new Error('sync boom');
      return Promise.resolve({ success: true, message: 'ok', data: [] });
    });
    await expect(runner.execute(BASE_CFG, 'list')).rejects.toThrow('sync boom');
    expect((await runner.execute(BASE_CFG, 'list')).success).toBe(true);
    await runner.close();

    const origWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
    class FaultyWorker {
      static instances: FaultyWorker[] = [];
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: ((ev: ErrorEvent) => void) | null = null;
      terminated = 0;
      constructor(private readonly url: string) {
        FaultyWorker.instances.push(this);
      }
      postMessage() {
        if (this.url === 'throw-post') throw new Error('post failed');
      }
      terminate() {
        this.terminated++;
      }
    }
    Object.defineProperty(globalThis, 'Worker', {
      configurable: true,
      writable: true,
      value: FaultyWorker,
    });
    try {
      await expect(
        executeBackupWorker('throw-post', {}, 'status', undefined, new AbortController().signal)
      ).rejects.toThrow('post failed');
      expect(FaultyWorker.instances.at(-1)!.terminated).toBe(1);

      const pending = executeBackupWorker(
        'null-reply',
        {},
        'status',
        undefined,
        new AbortController().signal
      );
      FaultyWorker.instances.at(-1)!.onmessage?.({ data: null } as MessageEvent);
      await expect(pending).rejects.toThrow('malformed reply');
      expect(FaultyWorker.instances.at(-1)!.terminated).toBe(1);
    } finally {
      if (origWorker) Object.defineProperty(globalThis, 'Worker', origWorker);
    }

    const origWhich = Bun.which;
    (Bun as { which: typeof Bun.which }).which = () => null;
    try {
      const res = (await executeBackupProcess(
        { PATH: '', BUNQUEUE_DATA_PATH: BASE_CFG.dataPath, NO_COLOR: '1' },
        'status',
        undefined,
        new AbortController().signal
      )) as { success?: boolean };
      expect(typeof res.success).toBe('boolean');
    } finally {
      (Bun as { which: typeof Bun.which }).which = origWhich;
    }
  });

  test('11: jsonSafeWorkflowValue formats all TypedArrays, DataView, and ArrayBuffer as binary markers', () => {
    const ab = new ArrayBuffer(12);
    expect(
      jsonSafeWorkflowValue({
        u16: new Uint16Array([1, 2]),
        i32: new Int32Array([3, 4, 5]),
        dv: new DataView(ab, 2, 6),
        raw: ab,
      })
    ).toEqual({
      u16: '<binary 4 B>',
      i32: '<binary 12 B>',
      dv: '<binary 6 B>',
      raw: '<binary 12 B>',
    });
  });

  test('12: dbTables uses deferred WAL snapshot, dbRows streams WITHOUT ROWID, dbExportCsv chunks cleanly', () => {
    const walPath = makeDb((db) => {
      db.run('PRAGMA journal_mode = WAL');
      db.run('CREATE TABLE items (id TEXT PRIMARY KEY)');
      db.run("INSERT INTO items VALUES ('before')");
    });
    let writerCommitted = false;
    const tables = dbTables(walPath, {
      afterList: () => {
        const w = Bun.spawnSync({
          cmd: [
            process.execPath,
            '-e',
            `import { Database } from 'bun:sqlite'; const d = new Database(${JSON.stringify(walPath)}); d.run("INSERT INTO items VALUES ('after')"); d.close();`,
          ],
        });
        if (w.exitCode !== 0) throw new Error(w.stderr.toString());
        writerCommitted = true;
      },
    });
    expect(writerCommitted).toBe(true);
    expect(tables.find((t) => t.name === 'items')?.rows).toBe(1);

    const dbPath = makeDb((db) => {
      db.run('CREATE TABLE wr (id TEXT PRIMARY KEY, val TEXT) WITHOUT ROWID');
      db.query('INSERT INTO wr VALUES (?, ?)').run('k1', 'A'.repeat(2500));
      db.run('CREATE TABLE bigcsv (v TEXT)');
      const ins = db.prepare('INSERT INTO bigcsv VALUES (?)');
      for (let i = 0; i < 400; i++) ins.run(`row-${String(i).padStart(4, '0')}-${'x'.repeat(200)}`);
    });
    const wrPage = dbRows(dbPath, 'wr', 10, 0);
    expect(wrPage.rowids).toEqual([null]);
    expect(wrPage.truncatedCells).toEqual([[false, true]]);
    expect(String(wrPage.rows[0][1]).endsWith('…')).toBe(true);

    const exported = dbExportCsv(dbPath, 'bigcsv');
    expect(exported.rowCount).toBe(400);
    expect(exported.bytes).toBeGreaterThan(64 * 1024);
    expect(exported.content.byteOffset).toBe(0);
    expect(exported.content.buffer.byteLength).toBe(exported.bytes);
  });

  test('15: ProcessLogs slices large newline-free chunks, CA PEM cache keys on (path, mtimeMs, size), configStore saves cleanly', async () => {
    const logs = new ProcessLogs();
    const payload = new TextEncoder().encode('X'.repeat(20_000));
    await logs.capture(
      new ReadableStream({
        start(c) {
          c.enqueue(payload);
          c.close();
        },
      }),
      'stdout',
      1,
      () => true
    );
    expect(logs.get().map((entry) => entry.line.length)).toEqual([8192, 8192, 3616]);

    const dir = mkdtempSync(join(tmpdir(), 'bq-batch-c-ca-'));
    tempDirs.push(dir);
    const caPath = join(dir, 'ca.pem');
    const fixedTime = new Date(1_700_000_000_000);
    writeFileSync(caPath, 'PEM-ONE-1234');
    utimesSync(caPath, fixedTime, fixedTime);
    expect(await readCachedCaPem(caPath)).toBe('PEM-ONE-1234');
    writeFileSync(caPath, 'PEM-TWO-5678');
    utimesSync(caPath, fixedTime, fixedTime);
    expect(await readCachedCaPem(caPath)).toBe('PEM-ONE-1234');
    writeFileSync(caPath, 'PEM-THREE-UPDATED');
    expect(await readCachedCaPem(caPath)).toBe('PEM-THREE-UPDATED');

    const store = new FileConfigStore(join(dir, 'cfg.json'));
    store.save(BASE_CFG);
    expect(store.load(BASE_CFG)).toEqual(BASE_CFG);
  });
});
