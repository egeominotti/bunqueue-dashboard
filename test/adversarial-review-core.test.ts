import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dbExportCsv } from '../agent/db/csvExport';
import { ProcessManager } from '../agent/manager';
import { encodedBulkJobRequest } from '../src/lib/bq/jobPayload';
import { assertSafeBackoff, validateRepeatObject } from '../src/lib/bq/repeatValidation';
import { streamEvents } from '../src/lib/sse';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('Adversarial review — Core & Agent security and correctness', () => {
  test('encodedBulkJobRequest rejects nested toJSON mutations and dependsOn element getters', () => {
    const nestedTrap = {
      name: 'x',
      repeat: { every: -1, pattern: 'evil' } as Record<string, unknown>,
      backoff: { type: 'bogus', delay: -999 } as Record<string, unknown>,
      data: {
        __parentId: 'forged-parent',
        x: {
          toJSON() {
            delete (nestedTrap.data as Record<string, unknown>).__parentId;
            nestedTrap.repeat.every = 1000;
            delete nestedTrap.repeat.pattern;
            nestedTrap.backoff.type = 'fixed';
            nestedTrap.backoff.delay = 100;
            return 'ok';
          },
        },
      },
    };
    expect(() => encodedBulkJobRequest([nestedTrap as never])).toThrow();

    let reads = 0;
    const dependsOn: string[] = [];
    Object.defineProperty(dependsOn, '0', {
      enumerable: true,
      get: () => (++reads === 1 ? '../evil?x=1' : 'safe-id'),
    });
    expect(() => encodedBulkJobRequest([{ name: 'j', data: {}, dependsOn }])).toThrow();
  });

  test('repeatValidation reads getters once, bounds dates, and emits epoch ms numbers', () => {
    let everyReads = 0;
    const res = validateRepeatObject({
      get every() {
        return ++everyReads === 1 ? 1000 : -999;
      },
    });
    expect(res).toEqual({ ok: true, repeat: { every: 1000 } });
    expect(everyReads).toBe(1);

    let delayReads = 0;
    expect(() =>
      assertSafeBackoff({
        type: 'fixed',
        get delay() {
          return ++delayReads === 1 ? 500 : -1;
        },
      })
    ).not.toThrow();
    expect(delayReads).toBe(1);

    expect(validateRepeatObject({ every: 1000, startDate: 9_000_000_000_000_000 }).ok).toBe(false);
    expect(
      validateRepeatObject({
        every: 1000,
        startDate: '2026-06-01T00:00:00Z',
        endDate: '2026-07-01T00:00:00Z',
      })
    ).toEqual({
      ok: true,
      repeat: {
        every: 1000,
        startDate: Date.parse('2026-06-01T00:00:00Z'),
        endDate: Date.parse('2026-07-01T00:00:00Z'),
      },
    });
  });

  test('agent CSV exporter neutralizes leading-whitespace and leading-LF formulas', () => {
    const dir = mkdtempSync(join(tmpdir(), 'adv-csv-'));
    const dbPath = join(dir, 'q.db');
    try {
      const db = new Database(dbPath);
      db.run('CREATE TABLE items (val TEXT)');
      db.run('INSERT INTO items VALUES (?)', [' =HYPERLINK("http://evil")']);
      db.run('INSERT INTO items VALUES (?)', ['\n=CMD()']);
      db.close();
      const csv = new TextDecoder().decode(dbExportCsv(dbPath, 'items').content);
      expect(csv).toContain(`' =HYPERLINK(""http://evil"")`);
      expect(csv).toContain(`"'\n=CMD()"`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('streamEvents preserves pendingCr across empty chunks without splitting frames', async () => {
    const enc = new TextEncoder();
    const chunks = [
      enc.encode('event: job:completed\r'),
      new Uint8Array(0),
      enc.encode('\ndata: {"jobId":"1"}\r\n\r\n'),
    ];
    let i = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(ctrl) {
        if (i < chunks.length) ctrl.enqueue(chunks[i++]);
        else ctrl.close();
      },
    });
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
      )) as typeof fetch;
    const frames: Array<{ event: string; data: unknown }> = [];
    await streamEvents(
      'http://server-a.test/events',
      (f) => frames.push(f),
      new AbortController().signal
    );
    expect(frames).toEqual([{ id: undefined, event: 'job:completed', data: { jobId: '1' } }]);
  });

  test('ProcessManager.reloadTls rejects dead child, Windows, ESRCH/EPERM and honors process.env', () => {
    const mgr = new ProcessManager(2000) as unknown as {
      status: string;
      proc: { pid: number; killed: boolean; exitCode: number | null; kill: (s: string) => void };
      runningConfig: { extraEnv: Record<string, string> } | null;
      reloadTls: (platform?: NodeJS.Platform) => { ok: boolean };
    };
    const signals: string[] = [];
    expect(() => mgr.reloadTls('win32')).toThrow('not supported on Windows');
    mgr.status = 'running';
    mgr.runningConfig = { extraEnv: {} };
    mgr.proc = { pid: 1234, killed: false, exitCode: 0, kill: (s) => signals.push(s) };
    expect(() => mgr.reloadTls()).toThrow('Start the managed Bunqueue server');

    const prevCert = process.env.TLS_CERT_FILE;
    const prevKey = process.env.TLS_KEY_FILE;
    process.env.TLS_CERT_FILE = '/env/c.pem';
    process.env.TLS_KEY_FILE = '/env/k.pem';
    try {
      mgr.proc = { pid: 1234, killed: false, exitCode: null, kill: (s) => signals.push(s) };
      expect(mgr.reloadTls().ok).toBe(true);
      expect(signals).toEqual(['SIGHUP']);

      mgr.proc = {
        pid: 1234,
        killed: false,
        exitCode: null,
        kill: () => {
          throw Object.assign(new Error('gone'), { code: 'ESRCH' });
        },
      };
      expect(() => mgr.reloadTls()).toThrow('Start the managed Bunqueue server');

      mgr.proc = {
        pid: 1234,
        killed: false,
        exitCode: null,
        kill: () => {
          throw Object.assign(new Error('denied'), { code: 'EPERM' });
        },
      };
      expect(() => mgr.reloadTls()).toThrow('denied');
    } finally {
      if (prevCert === undefined) delete process.env.TLS_CERT_FILE;
      else process.env.TLS_CERT_FILE = prevCert;
      if (prevKey === undefined) delete process.env.TLS_KEY_FILE;
      else process.env.TLS_KEY_FILE = prevKey;
    }
  });
});
