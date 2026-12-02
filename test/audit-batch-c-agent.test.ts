import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { ProcessManager, type ServerConfig } from '../agent/manager';
import {
  AgentLifecycleGate,
  createFetchHandler,
  isHostAllowed,
  resolveServerControlTarget,
} from '../agent/server';

const tempPaths: string[] = [];
const BASE_CFG: ServerConfig = {
  command: 'bunqueue',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: '/tmp/batch-c-unused.db',
  extraEnv: {},
};

function makeDb(init?: (db: Database) => void): string {
  const path = `/tmp/bq-batch-c-${process.pid}-${crypto.randomUUID()}.db`;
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
});

describe('Batch C — server lifecycle, host policy, and external-mode guards', () => {
  test('1+4: shared shutdownSignal aborts remote waitUntilFinished during stalled loadJob', async () => {
    let connected!: () => void;
    const tcpConnected = new Promise<void>((resolve) => {
      connected = resolve;
    });
    const stalledTcp = Bun.listen({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        open() {
          connected();
        },
        data() {},
      },
    });
    const cfg = { ...BASE_CFG, tcpPort: stalledTcp.port };
    const snap = {
      status: 'running' as const,
      generation: 1,
      pid: 99999,
      startedAt: Date.now(),
      exitCode: null,
      config: cfg,
      runningConfig: cfg,
    };
    const manager = {
      getStatus: () => snap,
      getConfig: () => cfg,
      beginShutdown: () => undefined,
      shutdown: async () => ({ ...snap, status: 'stopped' as const }),
    } as unknown as ProcessManager;
    const lifecycle = new AgentLifecycleGate();
    const sharedShutdown = new AbortController();
    const localHandle = createFetchHandler(
      manager,
      { allowedOrigins: [], shutdownSignal: sharedShutdown.signal },
      undefined,
      undefined,
      undefined,
      lifecycle
    );
    const remoteHandle = createFetchHandler(
      manager,
      {
        allowedOrigins: [],
        token: 'secret',
        requireTokenForAll: true,
        shutdownSignal: sharedShutdown.signal,
      },
      undefined,
      undefined,
      undefined,
      lifecycle
    );
    try {
      const pending = remoteHandle(
        new Request(
          'http://agent/flows/jobs/j1/waitUntilFinished?queueName=q&ttl=30000&target=%2Fapi',
          { headers: { Authorization: 'Bearer secret' } }
        )
      );
      await tcpConnected;
      sharedShutdown.abort(new Error('dashboard shutting down'));
      const outcome = await Promise.race([
        Promise.all([localHandle.shutdown(), pending]).then(([, res]) => res.status),
        Bun.sleep(1000).then(() => 'deadlock' as const),
      ]);
      expect(outcome).not.toBe('deadlock');
      expect(outcome).toBeGreaterThanOrEqual(400);
    } finally {
      stalledTcp.stop(true);
    }
  });

  test('8: isHostAllowed rejects scheme/path Host headers and port 0 while keeping valid hosts', () => {
    const allowed = ['localhost', '127.0.0.1', '::1'];
    for (const bad of [
      'http://localhost',
      'http://localhost/evil',
      'https://127.0.0.1:6800/path',
      'localhost/path',
      'localhost:0',
      '[::1]:0',
      '[::1]:65536',
      '   ',
    ]) {
      expect(isHostAllowed(bad, allowed), bad).toBe(false);
    }
    expect(isHostAllowed('localhost:1', allowed)).toBe(true);
    expect(isHostAllowed('[::1]:65535', allowed)).toBe(true);
    expect(isHostAllowed('[::1]', allowed)).toBe(true);
  });

  test('9: external mode (BUNQUEUE_MANAGED=0) blocks /db/* and GET /workflows/* with 409', async () => {
    const dbPath = makeDb((db) => db.run('CREATE TABLE items (id TEXT)'));
    const manager = new ProcessManager();
    manager.setConfig({ dataPath: dbPath });
    const controlTarget = resolveServerControlTarget({
      BUNQUEUE_MANAGED: '0',
      BUNQUEUE_URL: 'http://127.0.0.1:6790',
    });
    const handle = createFetchHandler(manager, { allowedOrigins: [], controlTarget });
    try {
      for (const req of [
        new Request('http://agent/db/tables'),
        new Request('http://agent/db/info'),
        new Request('http://agent/db/tables/items'),
        new Request('http://agent/db/query', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sql: 'SELECT 1' }),
        }),
        new Request('http://agent/workflows'),
        new Request('http://agent/workflows/stats'),
        new Request('http://agent/workflows/wf-1?kind=active'),
      ]) {
        const res = await handle(req);
        expect(res.status, req.url).toBe(409);
        expect(((await res.json()) as { error: string }).error).toContain('BUNQUEUE_MANAGED=0');
      }
      expect((await handle(new Request('http://agent/does-not-exist'))).status).toBe(404);
    } finally {
      await handle.shutdown();
    }
  });
});
