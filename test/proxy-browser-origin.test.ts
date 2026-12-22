import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { forwardDevProxyOrigin } from '../scripts/devProxy';
import { upstreamHeaders } from '../scripts/serveUpstream';
import { handler } from './scripts-fixes.helpers';

// Bunqueue refuses a mutation whose browser Origin is neither its own host nor
// listed in CORS_ALLOW_ORIGIN. The dashboard proxies rewrite Host, so the
// Origin they already vetted must not reach the broker. These checks run
// against the installed Bunqueue, never a stub.
const DASHBOARD = 'http://127.0.0.1:8080';
const scratch = mkdtempSync(join(tmpdir(), 'bunqueue-proxy-origin-'));
let broker: ReturnType<typeof Bun.spawn>;
let api = '';

function freePort(): number {
  const probe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
  const port = probe.port as number;
  probe.stop(true);
  return port;
}

beforeAll(async () => {
  const httpPort = freePort();
  api = `http://127.0.0.1:${httpPort}`;
  const { CORS_ALLOW_ORIGIN: _cors, AUTH_TOKENS: _tokens, ...inherited } = process.env;
  broker = Bun.spawn(
    [process.execPath, resolve('node_modules/bunqueue/dist/cli/index.js'), 'start'],
    {
      cwd: scratch,
      env: {
        ...inherited,
        HOST: '127.0.0.1',
        HTTP_PORT: String(httpPort),
        TCP_PORT: String(freePort()),
        BUNQUEUE_DATA_PATH: join(scratch, 'broker.db'),
      },
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'ignore',
    }
  );
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (broker.exitCode !== null) throw new Error(`Bunqueue exited with ${broker.exitCode}`);
    const ready = await fetch(`${api}/ready`).catch(() => null);
    if (ready?.ok) return;
    await Bun.sleep(50);
  }
  throw new Error('Bunqueue did not become ready');
}, 20_000);

afterAll(async () => {
  broker.kill('SIGTERM');
  await broker.exited;
  rmSync(scratch, { recursive: true, force: true });
});

const post = (path: string, headers: Record<string, string>, body?: unknown) =>
  new Request(`${DASHBOARD}${path}`, {
    method: 'POST',
    headers: {
      ...headers,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('browser mutations through the all-in-one proxy reach a real Bunqueue', () => {
  test('the broker itself refuses the dashboard origin, so forwarding it would break every write', async () => {
    const direct = await fetch(`${api}/queues/orders/pause`, {
      method: 'POST',
      headers: { origin: DASHBOARD },
    });
    expect(direct.status).toBe(403);
  });

  test('a same-origin page can enqueue, pause and resume', async () => {
    const serve = handler({ api });
    const browser = { origin: DASHBOARD, 'sec-fetch-site': 'same-origin' };
    const added = await serve(
      post('/api/queues/orders/jobs', browser, { name: 'ship', data: { id: 1 } })
    );
    expect(await added.json()).toMatchObject({ ok: true });
    for (const action of ['pause', 'resume']) {
      const response = await serve(post(`/api/queues/orders/${action}`, browser));
      expect([action, response.status]).toEqual([action, 200]);
    }
  });

  test('an allowlisted origin on another site can write', async () => {
    const origin = 'https://dash.example.com';
    const serve = handler({ api, allowedOrigins: [origin], apiToken: 'secret' });
    const response = await serve(
      post('/api/queues/orders/pause', {
        origin,
        'sec-fetch-site': 'cross-site',
        authorization: 'Bearer secret',
      })
    );
    expect(response.status).toBe(200);
  });

  test.each(['https://evil.example', 'null'])(
    'still refuses the untrusted Origin %s',
    async (origin) => {
      const response = await handler({ api })(post('/api/queues/orders/pause', { origin }));
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ ok: false, error: 'Origin not allowed' });
    }
  );

  test('a cross-site request that hides its Origin is still refused by the broker', async () => {
    const response = await handler({ api })(
      post('/api/queues/orders/pause', { 'sec-fetch-site': 'cross-site' })
    );
    expect(response.status).toBe(403);
  });
});

describe('browser provenance headers on the upstream request', () => {
  test('drops a vetted Origin with its fetch-site hint and keeps the rest', () => {
    const headers = upstreamHeaders(
      new Headers({
        origin: DASHBOARD,
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        'last-event-id': '7',
      })
    );
    expect([...headers.keys()].sort()).toEqual(['content-type', 'last-event-id']);
  });

  test('keeps the fetch-site hint when there was no Origin to vet', () => {
    const headers = upstreamHeaders(new Headers({ 'sec-fetch-site': 'cross-site' }));
    expect(headers.get('sec-fetch-site')).toBe('cross-site');
  });
});

describe('Vite dev proxy', () => {
  const removed = (headers: { origin?: string; host?: string }) => {
    const names: string[] = [];
    forwardDevProxyOrigin({ removeHeader: (name) => names.push(name) }, { headers });
    return names;
  };

  test('drops the Origin only for the page the dev server itself serves', () => {
    expect(removed({ origin: 'http://localhost:5273', host: 'localhost:5273' })).toEqual([
      'origin',
    ]);
    expect(removed({ origin: 'http://evil.example', host: 'localhost:5273' })).toEqual([]);
    expect(removed({ origin: 'http://localhost:5274', host: 'localhost:5273' })).toEqual([]);
    expect(removed({ origin: 'null', host: 'localhost:5273' })).toEqual([]);
    expect(removed({ host: 'localhost:5273' })).toEqual([]);
  });
});
