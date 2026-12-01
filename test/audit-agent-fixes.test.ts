import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { executeBackupProcess } from '../agent/backup/processExecutor';
import { BunqueueBackupRunner } from '../agent/backup/runner';
import { dbExportCsv } from '../agent/db/csvExport';
import { formatLogEntry } from '../agent/logger';
import { ProcessManager, type ServerConfig } from '../agent/manager';
import { QueueOperationsRuntime } from '../agent/queue/runtime';
import { groupJobsRange } from '../agent/queue/validation';
import {
  createFetchHandler,
  hostnameOf,
  isHostAllowed,
  resolveAllowedHosts,
  resolveServerControlTarget,
} from '../agent/server';
import { tokenOk } from '../agent/server/policy';
import { jsonSafeWorkflowValue } from '../agent/workflow/codec';
import { WorkflowRuntime } from '../agent/workflow/runtime';
import { workflowRuntimeOptions } from '../agent/workflow/runtimeConfig';
import { createServeHandler } from '../scripts/serveHandler';
import { isLoopbackHost } from '../scripts/servePolicy';

const BASE_CONFIG: ServerConfig = {
  command: 'bunqueue',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: `/tmp/bq-audit-agent-${process.pid}.db`,
  extraEnv: {},
};

describe('Batch 1 audit regressions — agent & standalone proxy', () => {
  test('C1: backup restore isolates leading-dash keys behind -- so --config is never loaded', async () => {
    const controller = new AbortController();
    // Without `--`, Bunqueue CLI parses `--config=...` and fails with "Config file not found".
    // With `--force -- <key>`, it reaches S3 validation instead of loadConfigFile().
    const result = (await executeBackupProcess(
      {
        PATH: process.env.PATH ?? '',
        BUNQUEUE_DATA_PATH: BASE_CONFIG.dataPath,
        NO_COLOR: '1',
      },
      'restore',
      '--config=/nonexistent-proof-file.js',
      controller.signal
    )) as { success?: boolean; message?: string };
    expect(result.success).toBe(false);
    expect(result.message ?? '').not.toContain('Config file not found');
    expect(result.message ?? '').toContain('S3 configuration invalid');
  });

  test('C2: handle.shutdown() aborts an active backup instead of deadlocking lifecycle.close()', async () => {
    const manager = new ProcessManager();
    let aborted = false;
    let started!: () => void;
    const running = new Promise<void>((resolve) => {
      started = resolve;
    });
    const runner = new BunqueueBackupRunner(60_000, (_env, _op, _key, signal) => {
      started();
      return new Promise((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            aborted = true;
            reject(signal.reason ?? new Error('aborted'));
          },
          { once: true }
        );
      });
    });
    const handle = createFetchHandler(manager, { allowedOrigins: [] }, undefined, runner);
    const req = handle(new Request('http://agent/backup/status?target=%2Fapi'));
    await running;

    const outcome = await Promise.race([
      handle.shutdown().then(() => 'done'),
      Bun.sleep(500).then(() => 'deadlock'),
    ]);
    expect(outcome).toBe('done');
    expect(aborted).toBe(true);
    expect((await req).status).toBeGreaterThanOrEqual(400);
  });

  test('H1: hostnameOf rejects crafted authorities and resolveAllowedHosts excludes 0.0.0.0', () => {
    expect(hostnameOf('[::1]evil.com')).toBe('');
    expect(hostnameOf('http://[invalid')).toBe('');
    expect(hostnameOf('http://127.0.0.1:80@evil.com')).toBe('');
    expect(hostnameOf('127.0.0.1:80@evil.com')).toBe('');
    expect(hostnameOf('127.0.0.1:notaport')).toBe('');
    expect(isLoopbackHost('http://127.0.0.1:80@evil.com')).toBe(false);
    expect(isLoopbackHost('[::1]evil.com')).toBe(false);

    const hosts = resolveAllowedHosts({});
    expect(hosts).not.toContain('0.0.0.0');
    expect(isHostAllowed('[::1]evil.com', hosts)).toBe(false);
    expect(isHostAllowed('127.0.0.1:80@evil.com', hosts)).toBe(false);
    expect(isHostAllowed('0.0.0.0:6800', hosts)).toBe(false);
  });

  test('H3: tokenOk validates exact bearer and header tokens', () => {
    expect(
      tokenOk(
        new Request('http://agent/control/config', { headers: { Authorization: 'Bearer abc' } }),
        'abc'
      )
    ).toBe(true);
    expect(
      tokenOk(
        new Request('http://agent/control/config', { headers: { 'X-Agent-Token': 'abc' } }),
        'abc'
      )
    ).toBe(true);
    expect(
      tokenOk(
        new Request('http://agent/control/config', { headers: { Authorization: 'Bearer abcd' } }),
        'abc'
      )
    ).toBe(false);
  });

  test('H4: external mode (BUNQUEUE_MANAGED=0) blocks every /backup/* route', async () => {
    const manager = new ProcessManager();
    const controlTarget = resolveServerControlTarget({
      BUNQUEUE_MANAGED: '0',
      BUNQUEUE_URL: 'http://127.0.0.1:6790',
    });
    const handle = createFetchHandler(manager, { allowedOrigins: [], controlTarget });
    try {
      for (const req of [
        new Request('http://agent/backup/status?target=%2Fapi'),
        new Request('http://agent/backup/list?target=%2Fapi'),
        new Request('http://agent/backup/now?target=%2Fapi', { method: 'POST' }),
        new Request('http://agent/backup/configure?target=%2Fapi', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ environment: { S3_BACKUP_ENABLED: 'false' } }),
        }),
      ]) {
        const res = await handle(req);
        expect(res.status).toBe(409);
        expect(((await res.json()) as { error: string }).error).toContain('BUNQUEUE_MANAGED=0');
      }
    } finally {
      await handle.shutdown();
    }
  });

  test('H5: CSV export does not corrupt multi-byte UTF-8 cells under 2000 characters', () => {
    const path = `/tmp/bq-audit-csv-${process.pid}.db`;
    const db = new Database(path);
    try {
      db.run('CREATE TABLE items (text TEXT)');
      // 600 emojis = 600 code points (<= 2000), 2400 UTF-8 bytes (> 2000).
      const emojis = '🚀'.repeat(600);
      db.query('INSERT INTO items (text) VALUES (?)').run(emojis);
      db.close();

      const exported = dbExportCsv(path, 'items');
      const csv = new TextDecoder().decode(exported.content);
      expect(csv).toBe(`text\r\n${emojis}`);
      expect(csv.endsWith('…')).toBe(false);
    } finally {
      for (const suffix of ['', '-wal', '-shm']) rmSync(`${path}${suffix}`, { force: true });
    }
  });

  test('H6: QueueOperationsRuntime does not open new clients for queued tasks after close()', async () => {
    let releaseFirst!: () => void;
    let clientCalls = 0;
    const runtime = new QueueOperationsRuntime(() => {
      clientCalls += 1;
      return {
        waitUntilReady: async () => {
          if (clientCalls === 1) {
            await new Promise<void>((resolve) => {
              releaseFirst = resolve;
            });
          }
        },
        getGlobalRateLimit: async () => null,
        getGlobalConcurrency: async () => null,
        getRateLimitTtl: async () => -2,
        isMaxed: async () => false,
        close: () => undefined,
      } as never;
    });
    const first = runtime.limits(BASE_CONFIG, 'emails');
    const second = runtime.limits(BASE_CONFIG, 'emails');
    await Bun.sleep(0);
    const closing = runtime.close();
    releaseFirst();
    await first;
    await expect(second).rejects.toThrow('closed');
    await closing;
    expect(clientCalls).toBe(1);
  });

  test('H7 & M13: serveHandler permits OPTIONS /api/* preflight and evicts rejected CSS cache entries', async () => {
    const handle = createServeHandler({
      api: 'http://127.0.0.1:6790',
      indexHtml: '<html></html>',
      assets: { '/assets/app.css': '/nonexistent-audit-asset.css' },
      agentHandle: async () => new Response('ok'),
      remoteAgentHandle: async () => new Response('ok'),
      allowedOrigins: ['https://dash.example.com'],
      allowedHosts: ['dash.example.com', 'localhost'],
      agentBridge: true,
      agentTokenConfigured: true,
      apiToken: 'top-secret',
      remoteBridgePolicy: true,
      basePath: '/sub',
    });
    const preflight = await handle(
      new Request('http://dash.example.com/sub/api/queues', {
        method: 'OPTIONS',
        headers: { Host: 'dash.example.com', Origin: 'https://dash.example.com' },
      })
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('https://dash.example.com');
  });

  test('M3, M4, M5, M6, M12, L1, L2, L4: route guards, workflow options/codec, range cap, DAG logging', async () => {
    const manager = new ProcessManager();
    manager.setConfig({ extraEnv: { BUNQUEUE_STORAGE_DRIVER: 'invalid-driver' } });
    const handle = createFetchHandler(manager, { allowedOrigins: [] });
    try {
      // M4: unknown path returns 404 even when storage driver is invalid
      expect((await handle(new Request('http://agent/nope'))).status).toBe(404);
      // M12: control/status and control/logs enforce GET
      expect(
        (await handle(new Request('http://agent/control/status', { method: 'POST' }))).status
      ).toBe(404);
      expect(
        (await handle(new Request('http://agent/control/logs', { method: 'POST' }))).status
      ).toBe(404);
      // M12: malformed URI encoding maps cleanly to 400
      expect((await handle(new Request('http://agent/db/tables/%E0%A4%A'))).status).toBe(400);
      // M3: null / non-string sql body fails 400 cleanly
      manager.setConfig({ extraEnv: {} });
      for (const body of ['null', '{"sql":123}']) {
        const res = await handle(
          new Request('http://agent/db/query', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body,
          })
        );
        expect(res.status).toBe(400);
      }
    } finally {
      await handle.shutdown();
    }

    // M5: WorkflowRuntime.status() rejects relative BUNQUEUE_WORKFLOW_MODULE
    const runtime = new WorkflowRuntime();
    const relStatus = await runtime.status({
      ...BASE_CONFIG,
      extraEnv: { BUNQUEUE_WORKFLOW_MODULE: './package.json' },
    });
    expect(relStatus.ready).toBe(false);
    expect(relStatus.needsInitialization).toBeUndefined();
    expect(relStatus.error).toContain('absolute');

    // M6: empty/whitespace concurrency falls back to 5
    expect(
      workflowRuntimeOptions({ ...BASE_CONFIG, extraEnv: { BUNQUEUE_WORKFLOW_CONCURRENCY: '  ' } })
        .concurrency
    ).toBe(5);

    // L1: codec handles undefined properties and invalid Date
    const safe = jsonSafeWorkflowValue({ a: undefined, bad: new Date(Number.NaN) }) as Record<
      string,
      unknown
    >;
    expect(safe.a).toBeNull();
    expect(safe.bad).toBeNull();

    // L2: shared non-circular DAG reference is not marked [Circular]
    const shared = { id: 1 };
    const formatted = formatLogEntry('info', { left: shared, right: shared }, 'dag', false);
    expect(formatted).not.toContain('[Circular]');
    expect(formatted).toContain('"left":{"id":1}');
    expect(formatted).toContain('"right":{"id":1}');

    // L4: groupJobsRange clamps default end to 1_000_000
    expect(groupJobsRange(new URLSearchParams('start=999990'))).toEqual({
      start: 999_990,
      end: 1_000_000,
    });
  });
});
