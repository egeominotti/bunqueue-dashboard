import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuditTrail } from '../agent/governance/auditTrail';
import {
  attributeAuditClient,
  clientAddress,
  type Governance,
  governanceFromEnv,
  governRequest,
  parseReadOnlyFlag,
  withGovernanceMeta,
} from '../agent/governance/governance';
import { ProcessManager } from '../agent/manager';
import { createFetchHandler } from '../agent/server';
import { createServeHandler } from '../scripts/serveHandler';
import { READ_ONLY_META_NAME } from '../shared/governancePolicy';

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'bq-audit-'));
  dirs.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const record = (path: string, status = 200) => ({
  at: 1,
  surface: 'api' as const,
  method: 'POST',
  path,
  status,
  outcome: 'ok' as const,
  durationMs: 3,
  client: '10.0.0.7',
});

describe('AuditTrail', () => {
  test('keeps the newest entries within capacity, newest first', () => {
    const trail = new AuditTrail({ capacity: 3 });
    for (let index = 1; index <= 5; index++) trail.record(record(`/queues/q${index}/pause`));
    const snapshot = trail.snapshot();
    expect(snapshot.entries.map((entry) => entry.seq)).toEqual([5, 4, 3]);
    expect(snapshot).toMatchObject({ capacity: 3, persistent: false, latestSeq: 5 });
    expect(trail.snapshot({ limit: 1 }).entries.map((entry) => entry.seq)).toEqual([5]);
    expect(trail.snapshot({ after: 4 }).entries.map((entry) => entry.seq)).toEqual([5]);
    expect(trail.snapshot({ after: 5 }).entries).toEqual([]);
  });

  test('appends JSON Lines to an owner-only file', async () => {
    const filePath = join(tempDir(), 'nested', 'audit.jsonl');
    const trail = new AuditTrail({ filePath });
    trail.record(record('/queues/a/pause'));
    trail.record(record('/queues/b/resume', 409));
    await trail.flush();
    const lines = readFileSync(filePath, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(lines.map((line) => [line.seq, line.path, line.status])).toEqual([
      [1, '/queues/a/pause', 200],
      [2, '/queues/b/resume', 409],
    ]);
    expect(statSync(filePath).mode & 0o777).toBe(0o600);
    expect(trail.snapshot().persistent).toBe(true);
  });

  test('a failing file sink is reported once and never throws', async () => {
    const blocker = join(tempDir(), 'not-a-dir');
    await Bun.write(blocker, 'file');
    const errors: unknown[] = [];
    const trail = new AuditTrail({
      filePath: join(blocker, 'audit.jsonl'),
      onSinkError: (e) => errors.push(e),
    });
    trail.record(record('/queues/a/pause'));
    trail.record(record('/queues/b/pause'));
    await trail.flush();
    expect(errors).toHaveLength(1);
    expect(trail.snapshot().entries).toHaveLength(2);
  });
});

describe('governance configuration', () => {
  test('read-only flag is strict', () => {
    for (const value of ['1', 'true', 'YES', ' on ']) expect(parseReadOnlyFlag(value)).toBe(true);
    for (const value of [undefined, '', '0', 'false', 'off'])
      expect(parseReadOnlyFlag(value)).toBe(false);
    expect(() => parseReadOnlyFlag('ture')).toThrow('Invalid DASHBOARD_READ_ONLY');
  });

  test('env builds the trail and validates capacity', () => {
    const governance = governanceFromEnv({
      DASHBOARD_READ_ONLY: '1',
      DASHBOARD_AUDIT_CAPACITY: '50',
    });
    expect(governance.readOnly).toBe(true);
    expect(governance.audit.capacity).toBe(50);
    expect(() => governanceFromEnv({ DASHBOARD_AUDIT_CAPACITY: '5' })).toThrow(
      'DASHBOARD_AUDIT_CAPACITY'
    );
  });

  test('client address takes the hop the trusted proxy appended, never a forged one', () => {
    const request = new Request('http://x/', {
      headers: { 'x-forwarded-for': '198.51.100.66, 203.0.113.9' },
    });
    expect(clientAddress(request, '10.0.0.1', true)).toBe('203.0.113.9');
    expect(clientAddress(request, '10.0.0.1', false)).toBe('10.0.0.1');
    expect(clientAddress(new Request('http://x/'), undefined, false)).toBe('unknown');
  });

  test('read-only mode is announced to the browser in index.html', () => {
    const html = '<html><head><title>x</title></head><body></body></html>';
    expect(withGovernanceMeta(html, governanceFromEnv({}))).toBe(html);
    expect(withGovernanceMeta(html, governanceFromEnv({ DASHBOARD_READ_ONLY: '1' }))).toContain(
      `<meta name="${READ_ONLY_META_NAME}" content="true" /></head>`
    );
  });

  test('a thrown handler is audited as a 500 and still propagates', async () => {
    const governance: Governance = { readOnly: false, audit: new AuditTrail() };
    const run = governRequest(
      governance,
      'api',
      new Request('http://x/api/queues/a/pause', { method: 'POST' }),
      '/queues/a/pause',
      'c',
      () => Promise.reject(new Error('boom')),
      () => new Response(null, { status: 403 })
    );
    await expect(run).rejects.toThrow('boom');
    expect(governance.audit.snapshot().entries[0]).toMatchObject({
      status: 500,
      outcome: 'failed',
    });
  });
});

test('an HTTP 200 { ok: false } answer is audited as failed without delaying the caller', async () => {
  const governance: Governance = { readOnly: false, audit: new AuditTrail() };
  const change = (body: unknown) =>
    governRequest(
      governance,
      'api',
      new Request('http://x/api/queues/a/pause', { method: 'POST' }),
      '/queues/a/pause',
      'c',
      () => Promise.resolve(Response.json(body)),
      () => new Response(null, { status: 403 })
    );
  const refused = await change({ ok: false, error: 'Queue not found' });
  expect(await refused.json()).toEqual({ ok: false, error: 'Queue not found' });
  await change({ ok: true });
  for (let i = 0; i < 50 && governance.audit.snapshot().entries.length < 2; i++) {
    await Bun.sleep(1);
  }
  expect(governance.audit.snapshot().entries.map((entry) => entry.outcome)).toEqual([
    'ok',
    'failed',
  ]);
});

const ORIGIN = 'http://localhost:5273';
const agentRequest = (path: string, method = 'GET', body?: unknown, token?: string) =>
  new Request(`http://127.0.0.1:6800${path}`, {
    method,
    headers: {
      Origin: ORIGIN,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe('control agent governance', () => {
  test('audits changes and serves the trail behind the agent token', async () => {
    const governance: Governance = { readOnly: false, audit: new AuditTrail() };
    const manager = new ProcessManager();
    const handle = createFetchHandler(manager, {
      allowedOrigins: [ORIGIN],
      token: 'tok',
      governance,
    });
    const update = agentRequest('/control/config', 'PUT', { httpPort: 7123 }, 'tok');
    attributeAuditClient(update, '198.51.100.4');
    expect((await handle(update)).status).toBe(200);
    expect((await handle(agentRequest('/control/status', 'GET', undefined, 'tok'))).status).toBe(
      200
    );

    expect((await handle(agentRequest('/audit'))).status).toBe(401);
    const audit = await (await handle(agentRequest('/audit', 'GET', undefined, 'tok'))).json();
    expect(audit).toMatchObject({ ok: true, readOnly: false, persistent: false, latestSeq: 1 });
    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0]).toMatchObject({
      surface: 'agent',
      method: 'PUT',
      path: '/control/config',
      status: 200,
      outcome: 'ok',
      client: '198.51.100.4',
    });
  });

  test('read-only mode blocks agent changes before they run', async () => {
    const governance: Governance = { readOnly: true, audit: new AuditTrail() };
    const manager = new ProcessManager();
    const before = manager.getConfig().httpPort;
    const handle = createFetchHandler(manager, { allowedOrigins: [ORIGIN], governance });
    const res = await handle(agentRequest('/control/config', 'PUT', { httpPort: 7999 }));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ ok: false, readOnly: true });
    expect(manager.getConfig().httpPort).toBe(before);
    expect((await handle(agentRequest('/control/status'))).status).toBe(200);
    expect(governance.audit.snapshot().entries[0]).toMatchObject({
      outcome: 'blocked',
      status: 403,
      client: 'loopback',
    });
  });
});

describe('dashboard server governance on /api', () => {
  const upstream = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (req) =>
      Response.json({ ok: true, method: req.method, path: new URL(req.url).pathname }),
  });
  afterAll(() => upstream.stop(true));

  const serve = (governance: Governance) =>
    createServeHandler({
      api: `http://127.0.0.1:${upstream.port}`,
      indexHtml: '<html></html>',
      assets: {},
      agentHandle: async () => new Response('agent'),
      remoteAgentHandle: async () => new Response('agent'),
      allowedOrigins: [ORIGIN],
      allowedHosts: ['localhost'],
      agentBridge: true,
      agentTokenConfigured: false,
      governance,
    });
  const server = { requestIP: () => ({ address: '192.0.2.10' }) };
  const apiRequest = (path: string, method = 'GET') =>
    new Request(`http://localhost:8080/api${path}`, {
      method,
      headers: { Host: 'localhost:8080', Origin: ORIGIN },
    });

  test('proxies and audits a change with the client address', async () => {
    const governance: Governance = { readOnly: false, audit: new AuditTrail() };
    const handle = serve(governance);
    const res = await handle(apiRequest('/queues/orders/pause', 'POST'), server);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ method: 'POST', path: '/queues/orders/pause' });
    await handle(apiRequest('/queues'), server);
    const entries = governance.audit.snapshot().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      surface: 'api',
      method: 'POST',
      path: '/queues/orders/pause',
      outcome: 'ok',
      client: '192.0.2.10',
    });
  });

  test('read-only mode answers 403 without reaching the broker; reads still pass', async () => {
    const governance: Governance = { readOnly: true, audit: new AuditTrail() };
    const handle = serve(governance);
    const blocked = await handle(apiRequest('/queues/orders/obliterate', 'POST'), server);
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get('x-frame-options')).toBe('DENY');
    expect(await blocked.json()).toMatchObject({ ok: false, readOnly: true });
    const read = await handle(apiRequest('/queues'), server);
    expect(read.status).toBe(200);
    const wait = await handle(apiRequest('/jobs/abc/wait', 'POST'), server);
    expect(wait.status).toBe(200);
    expect(governance.audit.snapshot().entries.map((entry) => entry.outcome)).toEqual(['blocked']);
  });
});
