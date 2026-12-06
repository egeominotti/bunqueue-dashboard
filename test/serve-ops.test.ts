import { describe, expect, test } from 'bun:test';
import { AuditTrail } from '../agent/governance/auditTrail';
import { AuthLimiter } from '../agent/governance/authLimiter';
import type { Governance } from '../agent/governance/governance';
import { createServeHandler } from '../scripts/serveHandler';
import { ServeMetrics } from '../scripts/serveMetrics';
import { handleOps, type ServeOperations, serveOperationsFromEnv } from '../scripts/serveOps';

const TOKEN = 'metrics-token-0123456789';

function setup(
  env: Record<string, string> = {},
  over: { basePath?: string; remote?: boolean } = {}
) {
  const governance: Governance = {
    readOnly: env.DASHBOARD_READ_ONLY === '1',
    audit: new AuditTrail(),
    authLimiter: new AuthLimiter({ maxFailures: 2 }),
  };
  const operations = serveOperationsFromEnv(env, governance, '9.9.9');
  const handle = createServeHandler({
    api: 'http://127.0.0.1:9',
    indexHtml: '<html></html>',
    assets: {},
    agentHandle: async () => new Response('agent'),
    remoteAgentHandle: async () => new Response('agent'),
    allowedOrigins: ['http://localhost:8080'],
    allowedHosts: ['localhost'],
    agentBridge: true,
    agentTokenConfigured: false,
    remoteBridgePolicy: over.remote ?? false,
    basePath: over.basePath ?? '',
    governance,
    operations,
  });
  return { governance, operations, handle };
}

const get = (path: string, host = 'localhost:8080', headers: Record<string, string> = {}) =>
  new Request(`http://${host}${path}`, { headers: { Host: host, ...headers } });

describe('probes', () => {
  test('liveness and readiness answer any Host, readiness fails while draining', async () => {
    const { handle, operations } = setup();
    const live = await handle(get('/-/healthz', '10.1.2.3:8080'));
    expect(live.status).toBe(200);
    expect(await live.text()).toBe('ok\n');
    expect(live.headers.get('Cache-Control')).toBe('no-store');
    expect(live.headers.get('X-Frame-Options')).toBe('DENY');
    expect((await handle(get('/-/readyz', '10.1.2.3:8080'))).status).toBe(200);
    operations.state.draining = true;
    const draining = await handle(get('/-/readyz'));
    expect(draining.status).toBe(503);
    expect(await draining.text()).toBe('draining\n');
  });

  test('live under the base path, refuse writes, and leave other paths to the app', async () => {
    const { handle } = setup({}, { basePath: '/ops' });
    expect((await handle(get('/ops/-/healthz'))).status).toBe(200);
    expect((await handle(get('/-/healthz'))).status).toBe(404);
    const post = await handle(
      new Request('http://localhost:8080/ops/-/healthz', { method: 'POST' })
    );
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, HEAD');
    const other = await handle(get('/ops/-/other'));
    expect(other.headers.get('content-type')).toContain('text/html');
  });
});

describe('/-/config', () => {
  test('announces managed brokers and the connection policy, behind the Host check', async () => {
    const { handle } = setup(
      { DASHBOARD_BROKERS: 'eu=http://internal-eu:6790', DASHBOARD_READ_ONLY: '1' },
      { basePath: '/ops' }
    );
    const res = await handle(get('/ops/-/config'));
    expect(await res.json()).toEqual({
      ok: true,
      readOnly: true,
      directBrokers: false,
      brokers: [{ id: 'eu', baseUrl: '/ops/brokers/eu' }],
    });
    expect((await handle(get('/ops/-/config', 'evil.example'))).status).toBe(403);
  });
});

describe('/-/metrics', () => {
  test('is served to loopback clients without a token', async () => {
    const { handle } = setup();
    await handle(get('/'));
    const res = await handle(get('/-/metrics'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/plain; version=0.0.4; charset=utf-8');
    const body = await res.text();
    expect(body).toContain('bunqueue_dashboard_info{version="9.9.9"} 1');
    expect(body).toContain('bunqueue_dashboard_http_requests_total{route="document",code="2xx"} 1');
    expect(body).toContain('# TYPE bunqueue_dashboard_upstream_request_duration_seconds histogram');
    expect(body).toContain('bunqueue_dashboard_read_only 0');
    expect(body).toContain('process_resident_memory_bytes ');
  });

  test('is refused to remote clients and rebinding hosts unless a token is configured', async () => {
    const remote = setup({}, { remote: true });
    expect((await remote.handle(get('/-/metrics'))).status).toBe(403);
    const local = setup();
    expect((await local.handle(get('/-/metrics', 'rebind.example'))).status).toBe(403);
  });

  test('with DASHBOARD_METRICS_TOKEN, needs the bearer token from any host and locks out guessers', async () => {
    const { handle } = setup({ DASHBOARD_METRICS_TOKEN: TOKEN }, { remote: true });
    const scrape = (token: string, address: string) =>
      handle(get('/-/metrics', '10.0.0.5:8080', { Authorization: `Bearer ${token}` }), {
        requestIP: () => ({ address }),
      });
    expect((await scrape(TOKEN, '10.9.0.1')).status).toBe(200);
    const head = await handle(
      new Request('http://10.0.0.5:8080/-/metrics', {
        method: 'HEAD',
        headers: { Authorization: `Bearer ${TOKEN}` },
      })
    );
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    const wrong = await scrape('nope', '10.9.0.2');
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get('WWW-Authenticate')).toBe('Bearer');
    await scrape('nope', '10.9.0.2');
    const locked = await scrape(TOKEN, '10.9.0.2');
    expect(locked.status).toBe(429);
    const body = await (await scrape(TOKEN, '10.9.0.1')).text();
    expect(body).toContain('bunqueue_dashboard_auth_failures_total 2');
    expect(body).toContain('bunqueue_dashboard_auth_lockouts_total 1');
    expect(body).toContain('bunqueue_dashboard_auth_locked_clients 1');
  });

  test('rejects a short metrics token at startup', () => {
    const governance: Governance = { readOnly: false, audit: new AuditTrail() };
    expect(() =>
      serveOperationsFromEnv({ DASHBOARD_METRICS_TOKEN: 'short' }, governance, 'v')
    ).toThrow('at least 16 characters');
  });

  test('needs governance to report', () => {
    const governance: Governance = { readOnly: false, audit: new AuditTrail() };
    const operations: ServeOperations = serveOperationsFromEnv({}, governance, 'v');
    const res = handleOps(get('/-/metrics'), '/-/metrics', {
      operations,
      basePath: '',
      hostAllowed: true,
      remote: false,
      client: 'loopback',
    });
    expect(res?.status).toBe(503);
  });
});

describe('ServeMetrics', () => {
  test('renders histograms, change outcomes and escaped labels', () => {
    const metrics = new ServeMetrics();
    metrics.observeUpstream('api', 0.02, true);
    metrics.observeUpstream('api', 3, true);
    metrics.observeUpstream('broker:"x"', 0, false);
    metrics.observeRequest('api', 200);
    metrics.observeRequest('api', 999);
    const audit = new AuditTrail();
    audit.record({
      at: 1,
      surface: 'api',
      method: 'POST',
      path: '/x',
      status: 200,
      outcome: 'ok',
      durationMs: 1,
      client: 'c',
    });
    audit.record({
      at: 1,
      surface: 'agent',
      method: 'POST',
      path: '/y',
      status: 403,
      outcome: 'blocked',
      durationMs: 1,
      client: 'c',
    });
    const body = metrics.render({
      version: 'v',
      governance: { readOnly: true, audit },
      brokers: ['eu', 'us'],
      draining: true,
    });
    expect(body).toContain(
      'bunqueue_dashboard_upstream_request_duration_seconds_bucket{target="api",le="0.025"} 1'
    );
    expect(body).toContain(
      'bunqueue_dashboard_upstream_request_duration_seconds_bucket{target="api",le="5"} 2'
    );
    expect(body).toContain(
      'bunqueue_dashboard_upstream_request_duration_seconds_bucket{target="api",le="+Inf"} 2'
    );
    expect(body).toContain(
      'bunqueue_dashboard_upstream_request_duration_seconds_count{target="api"} 2'
    );
    expect(body).toContain('bunqueue_dashboard_upstream_errors_total{target="broker:\\"x\\""} 1');
    expect(body).toContain('bunqueue_dashboard_http_requests_total{route="api",code="other"} 1');
    expect(body).toContain('bunqueue_dashboard_changes_total{surface="api",outcome="ok"} 1');
    expect(body).toContain('bunqueue_dashboard_changes_total{surface="agent",outcome="blocked"} 1');
    expect(body).toContain('bunqueue_dashboard_auth_failures_total 0');
    expect(body).toContain('bunqueue_dashboard_read_only 1');
    expect(body).toContain('bunqueue_dashboard_draining 1');
    expect(body).toContain('bunqueue_dashboard_brokers 2');
    expect(body.endsWith('\n')).toBe(true);
  });
});
