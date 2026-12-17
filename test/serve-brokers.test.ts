import { afterAll, describe, expect, test } from 'bun:test';
import { AuditTrail } from '../agent/governance/auditTrail';
import { AuthLimiter } from '../agent/governance/authLimiter';
import type { Governance } from '../agent/governance/governance';
import {
  brokerRoute,
  clientServerConfig,
  directBrokersAllowed,
  parseBrokers,
} from '../scripts/serveBrokers';
import { createServeHandler } from '../scripts/serveHandler';
import { serveOperationsFromEnv } from '../scripts/serveOps';

describe('DASHBOARD_BROKERS', () => {
  test('parses id=url pairs and normalizes the URLs', () => {
    expect(parseBrokers(' eu=http://bq-eu:6790/ , us-east-1=https://bq.example.com ')).toEqual([
      { id: 'eu', url: 'http://bq-eu:6790' },
      { id: 'us-east-1', url: 'https://bq.example.com' },
    ]);
    expect(parseBrokers(undefined)).toEqual([]);
    expect(parseBrokers(' , ')).toEqual([]);
  });

  test('rejects bad ids, URLs, duplicates and too many brokers', () => {
    expect(() => parseBrokers('EU=http://a:1')).toThrow('Invalid DASHBOARD_BROKERS entry');
    expect(() => parseBrokers('-eu=http://a:1')).toThrow('Invalid DASHBOARD_BROKERS entry');
    expect(() => parseBrokers('http://a:1')).toThrow('Invalid DASHBOARD_BROKERS entry');
    expect(() => parseBrokers('eu=ftp://a')).toThrow('only http:// and https://');
    expect(() => parseBrokers('eu=http://user:pw@a:1')).toThrow('credentials');
    expect(() => parseBrokers('eu=http://a:1,eu=http://b:1')).toThrow('twice');
    const many = Array.from({ length: 33 }, (_, i) => `b${i}=http://h${i}:1`).join(',');
    expect(() => parseBrokers(many)).toThrow('at most 32');
  });

  test('direct broker connections default off once the server manages brokers or is read-only', () => {
    const brokers = parseBrokers('eu=http://a:1');
    expect(directBrokersAllowed({}, [], false)).toBe(true);
    expect(directBrokersAllowed({}, brokers, false)).toBe(false);
    expect(directBrokersAllowed({}, [], true)).toBe(false);
    expect(directBrokersAllowed({ DASHBOARD_ALLOW_DIRECT_BROKERS: 'yes' }, brokers, true)).toBe(
      true
    );
    expect(directBrokersAllowed({ DASHBOARD_ALLOW_DIRECT_BROKERS: '0' }, [], false)).toBe(false);
    expect(() =>
      directBrokersAllowed({ DASHBOARD_ALLOW_DIRECT_BROKERS: 'maybe' }, [], false)
    ).toThrow('DASHBOARD_ALLOW_DIRECT_BROKERS');
  });

  test('splits broker routes and announces ids and paths, never URLs', () => {
    expect(brokerRoute('/brokers/eu/queues/a')).toEqual({ id: 'eu', path: '/queues/a' });
    expect(brokerRoute('/brokers/eu')).toEqual({ id: 'eu', path: '/' });
    expect(brokerRoute('/brokers/eu/')).toEqual({ id: 'eu', path: '/' });
    expect(brokerRoute('/brokers/')).toBeNull();
    expect(brokerRoute('/api/queues')).toBeNull();
    const config = clientServerConfig(parseBrokers('eu=http://secret-host:6790'), {
      readOnly: true,
      directBrokers: false,
      basePath: '/ops',
    });
    expect(config).toEqual({
      ok: true,
      readOnly: true,
      directBrokers: false,
      brokers: [{ id: 'eu', baseUrl: '/ops/brokers/eu' }],
    });
    expect(JSON.stringify(config)).not.toContain('secret-host');
  });
});

describe('server-managed broker proxy', () => {
  const upstream = (name: string) =>
    Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (req) =>
        Response.json({
          ok: true,
          broker: name,
          method: req.method,
          path: new URL(req.url).pathname,
          search: new URL(req.url).search,
          authorization: req.headers.get('authorization'),
          cookie: req.headers.get('cookie'),
        }),
    });
  const eu = upstream('eu');
  const us = upstream('us');
  afterAll(() => {
    eu.stop(true);
    us.stop(true);
  });

  const ORIGIN = 'http://localhost:8080';
  const socket = { requestIP: () => ({ address: '192.0.2.20' }) };
  function serve(governance: Governance, env: Record<string, string> = {}, over = {}) {
    const operations = serveOperationsFromEnv(
      {
        DASHBOARD_BROKERS: `eu=http://127.0.0.1:${eu.port},us=http://127.0.0.1:${us.port}`,
        ...env,
      },
      governance,
      '0.0.0-test'
    );
    return createServeHandler({
      api: 'http://127.0.0.1:9',
      indexHtml: '<html><head></head></html>',
      assets: {},
      agentHandle: async () => new Response('agent'),
      remoteAgentHandle: async () => new Response('agent'),
      allowedOrigins: [ORIGIN],
      allowedHosts: ['localhost'],
      agentBridge: true,
      agentTokenConfigured: false,
      governance,
      operations,
      ...over,
    });
  }
  const call = (path: string, method = 'GET', headers: Record<string, string> = {}) =>
    new Request(`http://localhost:8080${path}`, {
      method,
      headers: { Host: 'localhost:8080', Origin: ORIGIN, ...headers },
    });

  test('routes each id to its own broker with the query string, and audits the broker', async () => {
    const governance: Governance = { readOnly: false, audit: new AuditTrail() };
    const handle = serve(governance);
    const read = await handle(call('/brokers/us/queues?limit=5', 'GET', { Cookie: 'a=b' }), socket);
    expect(await read.json()).toMatchObject({
      broker: 'us',
      path: '/queues',
      search: '?limit=5',
      cookie: null,
    });
    const change = await handle(call('/brokers/eu/queues/orders/pause', 'POST'), socket);
    expect(await change.json()).toMatchObject({ broker: 'eu', path: '/queues/orders/pause' });
    // A 200 is recorded once its body proved it was not `{ ok: false }`.
    for (let i = 0; i < 50 && !governance.audit.snapshot().entries.length; i++) await Bun.sleep(1);
    expect(governance.audit.snapshot().entries).toEqual([
      expect.objectContaining({
        surface: 'api',
        broker: 'eu',
        path: '/queues/orders/pause',
        outcome: 'ok',
        client: '192.0.2.20',
      }),
    ]);
  });

  test('unknown brokers are 404 and never reach an upstream', async () => {
    const handle = serve({ readOnly: false, audit: new AuditTrail() });
    for (const path of ['/brokers/nope/queues', '/brokers', '/brokers/']) {
      const res = await handle(call(path), socket);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: 'Unknown broker' });
    }
  });

  test('read-only mode blocks broker changes like /api changes', async () => {
    const governance: Governance = { readOnly: true, audit: new AuditTrail() };
    const handle = serve(governance);
    const blocked = await handle(call('/brokers/eu/queues/orders/drain', 'POST'), socket);
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({ readOnly: true });
    expect((await handle(call('/brokers/eu/queues'), socket)).status).toBe(200);
    expect(governance.audit.snapshot().entries[0]).toMatchObject({
      outcome: 'blocked',
      broker: 'eu',
    });
  });

  test('foreign origins are refused and preflights answered', async () => {
    const handle = serve({ readOnly: false, audit: new AuditTrail() });
    const foreign = await handle(
      new Request('http://localhost:8080/brokers/eu/queues', {
        headers: { Host: 'localhost:8080', Origin: 'https://evil.example' },
      }),
      socket
    );
    expect(foreign.status).toBe(403);
    const preflight = await handle(call('/brokers/eu/queues', 'OPTIONS'), socket);
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
  });

  test('remote clients need BUNQUEUE_TOKEN and are locked out after repeated wrong tokens', async () => {
    const governance: Governance = {
      readOnly: false,
      audit: new AuditTrail(),
      authLimiter: new AuthLimiter({ maxFailures: 2, lockoutMs: 60_000 }),
    };
    const handle = serve(governance, {}, { remoteBridgePolicy: true, apiToken: 'secret-token' });
    const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
    expect((await handle(call('/brokers/eu/queues', 'GET', bearer('x')), socket)).status).toBe(401);
    const second = await handle(call('/api/queues', 'GET', bearer('y')), socket);
    expect(second.status).toBe(401);
    expect(second.headers.get('WWW-Authenticate')).toBe('Bearer');
    const locked = await handle(call('/brokers/eu/queues', 'GET', bearer('secret-token')), socket);
    expect(locked.status).toBe(429);
    expect(locked.headers.get('Retry-After')).toBe('60');
    const other = { requestIP: () => ({ address: '192.0.2.99' }) };
    const ok = await handle(call('/brokers/eu/queues', 'GET', bearer('secret-token')), other);
    expect(await ok.json()).toMatchObject({ broker: 'eu', authorization: 'Bearer secret-token' });
  });

  test('restricted connections pin connect-src to this origin', async () => {
    const restricted = serve({ readOnly: false, audit: new AuditTrail() });
    const csp = (await restricted(call('/'), socket)).headers.get('Content-Security-Policy');
    expect(csp).toEndWith("; connect-src 'self'");
    const open = serve(
      { readOnly: false, audit: new AuditTrail() },
      { DASHBOARD_ALLOW_DIRECT_BROKERS: '1' }
    );
    expect((await open(call('/'), socket)).headers.get('Content-Security-Policy')).not.toContain(
      'connect-src'
    );
  });

  test('an unreachable broker answers 502 and is counted', async () => {
    const governance: Governance = { readOnly: false, audit: new AuditTrail() };
    const operations = serveOperationsFromEnv(
      { DASHBOARD_BROKERS: 'down=http://127.0.0.1:9' },
      governance,
      't'
    );
    const handle = createServeHandler({
      api: 'http://127.0.0.1:9',
      indexHtml: '<html></html>',
      assets: {},
      agentHandle: async () => new Response('agent'),
      remoteAgentHandle: async () => new Response('agent'),
      allowedOrigins: [ORIGIN],
      allowedHosts: ['localhost'],
      agentBridge: true,
      agentTokenConfigured: false,
      governance,
      operations,
    });
    const res = await handle(call('/brokers/down/queues'), socket);
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toContain('bunqueue unreachable at http://127.0.0.1:9');
    expect(body.error).toBe('bunqueue unreachable at http://127.0.0.1:9 (connection refused)');
    const metrics = operations.metrics.render({
      version: 't',
      governance,
      brokers: ['down'],
      draining: false,
    });
    expect(metrics).toContain('bunqueue_dashboard_upstream_errors_total{target="broker:down"} 1');
    expect(metrics).toContain(
      'bunqueue_dashboard_http_requests_total{route="brokers",code="5xx"} 1'
    );
  });
});
