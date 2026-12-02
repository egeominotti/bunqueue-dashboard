import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServeHandler } from '../scripts/serveHandler';
import type { ServeHandlerOptions } from '../scripts/servePolicy';

const servers: Array<ReturnType<typeof Bun.serve>> = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

function makeHandler(overrides: Partial<ServeHandlerOptions> = {}) {
  return createServeHandler({
    api: 'http://127.0.0.1:1',
    indexHtml: '<html>ok</html>',
    assets: {},
    agentHandle: async (req) => Response.json({ url: req.url, origin: req.headers.get('origin') }),
    remoteAgentHandle: async (req) =>
      Response.json({ url: req.url, origin: req.headers.get('origin'), remote: true }),
    allowedOrigins: ['http://localhost:8080'],
    agentBridge: true,
    agentTokenConfigured: true,
    apiToken: 'api-secret',
    ...overrides,
  });
}

describe('Batch C — standalone server & proxy fixes', () => {
  test('1: serve.ts wires remoteAgentHandle into shutdown coordination', () => {
    const source = readFileSync(join(import.meta.dir, '..', 'scripts', 'serve.ts'), 'utf8');
    expect(source).toContain('remoteAgentHandle.beginShutdown()');
    expect(source).toContain('shutdownSignal: proxyShutdown.signal');
  });

  test('2: Bun.serve listeners configure idleTimeout: 130 and SSE proxy calls server.timeout(req, 0)', async () => {
    const agentSource = readFileSync(join(import.meta.dir, '..', 'agent', 'index.ts'), 'utf8');
    const serveSource = readFileSync(join(import.meta.dir, '..', 'scripts', 'serve.ts'), 'utf8');
    expect(agentSource).toContain('idleTimeout: 130');
    expect(serveSource.match(/idleTimeout:\s*130/g)?.length).toBe(2);

    const upstream = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () =>
        new Response('data: hi\n\n', {
          headers: { 'content-type': 'text/event-stream' },
        }),
    });
    servers.push(upstream);

    const timeouts: Array<{ url: string; seconds: number }> = [];
    const fakeServer = {
      timeout(request: Request, seconds: number) {
        timeouts.push({ url: request.url, seconds });
      },
    };
    const handle = makeHandler({ api: `http://127.0.0.1:${upstream.port}` }) as (
      req: Request,
      server?: typeof fakeServer
    ) => Promise<Response>;

    const sseRes = await handle(
      new Request('http://localhost:8080/api/events', {
        headers: { accept: 'text/event-stream' },
      }),
      fakeServer
    );
    expect(sseRes.status).toBe(200);
    await sseRes.body?.cancel();
    expect(timeouts.some((entry) => entry.seconds === 0)).toBe(true);

    // Non-SSE responses should NOT disable idle timeout
    const jsonUpstream = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () => Response.json({ ok: true }),
    });
    servers.push(jsonUpstream);
    const nonSseTimeouts: number[] = [];
    const jsonHandle = makeHandler({ api: `http://127.0.0.1:${jsonUpstream.port}` }) as (
      req: Request,
      server?: { timeout(req: Request, seconds: number): void }
    ) => Promise<Response>;
    const jsonRes = await jsonHandle(new Request('http://localhost:8080/api/queues'), {
      timeout: (_r, s) => nonSseTimeouts.push(s),
    });
    expect(jsonRes.status).toBe(200);
    expect(nonSseTimeouts).toEqual([]);
  });

  test('5: reverse-proxy default ports :443/:80 are accepted as same-origin and non-http(s) origins are rejected', async () => {
    const auth = { Authorization: 'Bearer api-secret' };

    const httpsDefaultPortHost = await makeHandler()(
      new Request('http://dash.example.com:443/api/queues/x/pause', {
        method: 'POST',
        headers: { ...auth, origin: 'https://dash.example.com' },
      })
    );
    expect(httpsDefaultPortHost.status).toBe(502);

    const httpsDefaultPortFwd = await makeHandler({ trustProxy: true })(
      new Request('http://internal:8080/api/queues/x/pause', {
        method: 'POST',
        headers: {
          ...auth,
          origin: 'https://dash.example.com',
          'x-forwarded-host': 'dash.example.com:443',
        },
      })
    );
    expect(httpsDefaultPortFwd.status).toBe(502);

    const httpDefaultPortFwd = await makeHandler({ trustProxy: true })(
      new Request('http://internal:8080/api/queues/x/pause', {
        method: 'POST',
        headers: {
          ...auth,
          origin: 'http://dash.example.com',
          'x-forwarded-host': 'dash.example.com:80',
        },
      })
    );
    expect(httpDefaultPortFwd.status).toBe(502);

    // Mismatched port (:80 on https origin or :443 on http origin) must stay 403
    const wrongPortForHttps = await makeHandler({ trustProxy: true })(
      new Request('http://internal:8080/api/queues/x/pause', {
        method: 'POST',
        headers: {
          ...auth,
          origin: 'https://dash.example.com',
          'x-forwarded-host': 'dash.example.com:80',
        },
      })
    );
    expect(wrongPortForHttps.status).toBe(403);

    // Non-http(s) origin protocols must be rejected even if host matches
    const ftpOrigin = await makeHandler()(
      new Request('http://dash.example.com/api/queues/x/pause', {
        method: 'POST',
        headers: { ...auth, origin: 'ftp://dash.example.com' },
      })
    );
    expect(ftpOrigin.status).toBe(403);
  });

  test('6: /api/* proxy strips hop-by-hop headers and replaces wildcard ACAO with locked CORS + Vary: Origin', async () => {
    const upstream = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () =>
        new Response(JSON.stringify({ ok: true }), {
          headers: {
            'content-type': 'application/json',
            connection: 'keep-alive, X-Hop-Secret',
            'keep-alive': 'timeout=5',
            'x-hop-secret': 'drop-me',
            'access-control-allow-origin': '*',
            'access-control-allow-credentials': 'true',
            vary: 'Accept-Encoding',
            'x-upstream-kept': 'yes',
          },
        }),
    });
    servers.push(upstream);

    const handle = makeHandler({
      api: `http://127.0.0.1:${upstream.port}`,
      allowedOrigins: ['http://localhost:8080'],
    });

    const allowedRes = await handle(
      new Request('http://localhost:8080/api/queues', {
        headers: { origin: 'http://localhost:8080' },
      })
    );
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers.get('connection')).toBeNull();
    expect(allowedRes.headers.get('keep-alive')).toBeNull();
    expect(allowedRes.headers.get('x-hop-secret')).toBeNull();
    expect(allowedRes.headers.get('x-upstream-kept')).toBe('yes');
    expect(allowedRes.headers.get('access-control-allow-origin')).toBe('http://localhost:8080');
    expect(allowedRes.headers.get('access-control-allow-credentials')).toBeNull();
    expect(allowedRes.headers.get('vary')).toContain('Accept-Encoding');
    expect(allowedRes.headers.get('vary')).toContain('Origin');

    // Same-origin (not in allowedOrigins) must NEVER receive wildcard ACAO: *
    const sameOriginRes = await handle(
      new Request('http://dash.example.com/api/queues', {
        headers: {
          origin: 'https://dash.example.com',
          authorization: 'Bearer api-secret',
        },
      })
    );
    expect(sameOriginRes.status).toBe(200);
    expect(sameOriginRes.headers.get('access-control-allow-origin')).toBeNull();
    expect(sameOriginRes.headers.get('vary')).toContain('Origin');
  });
});
