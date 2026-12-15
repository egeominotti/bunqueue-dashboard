import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { ProcessManager, type ServerConfig } from '../agent/manager';
import { createFetchHandler } from '../agent/server';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { ConfigFormFields } from '../src/pages/control/server/ConfigFormFields';
import { EnvVarsEditor } from '../src/pages/control/server/EnvVarsEditor';
import { StatusConsole } from '../src/pages/control/server/StatusConsole';
import { ServerControl } from '../src/pages/control/ServerControl';
import * as h from './control-pages-stable-fixes.helpers';

h.installStableFixHooks();
const realFetch = globalThis.fetch;
const noop = () => {};
const words = (s: string) => s.split(' ');
const cfg: ServerConfig = {
  command: 'bunqueue start',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: '/tmp/bq.db',
  extraEnv: {},
};
const tlsCfg = {
  ...cfg,
  extraEnv: { TLS_CERT_FILE: '/certs/c.pem', TLS_KEY_FILE: '/certs/k.pem' },
};
beforeEach(() =>
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: 'tok-a',
    agentToken: 'agent-a',
    refreshMs: 60_000,
  })
);
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('Bunqueue 2.9.23 agent TLS reload (SIGHUP) & ServerControl', () => {
  test('POST /control/reload-tls enforces auth/CSRF/preconditions and delivers SIGHUP', async () => {
    const manager = new ProcessManager(2000);
    const origins = ['http://localhost:5273'];
    const handler = createFetchHandler(manager, {
      allowedOrigins: origins,
      allowedHosts: ['127.0.0.1', 'localhost'],
      token: 'secret-token',
    });
    const post = (extra: Record<string, string> = {}) =>
      handler(
        new Request('http://127.0.0.1:6800/control/reload-tls', {
          method: 'POST',
          headers: {
            Host: '127.0.0.1:6800',
            Origin: 'http://localhost:5273',
            Authorization: 'Bearer secret-token',
            ...extra,
          },
        })
      );

    expect((await post({ Origin: 'https://evil.test' })).status).toBe(403);
    expect((await post({ Authorization: 'Bearer wrong' })).status).toBe(401);
    expect((await post()).status).toBe(409);

    const ext = createFetchHandler(manager, {
      allowedOrigins: origins,
      controlTarget: { mode: 'external', externalUrl: 'http://ext.test:6790' },
    });
    const extReq = new Request('http://127.0.0.1:6800/control/reload-tls', {
      method: 'POST',
      headers: { Origin: origins[0] },
    });
    expect((await ext(extReq)).status).toBe(409);

    const script = `process.on('SIGHUP', () => console.log('GOT_SIGHUP')); setInterval(() => {}, 1000);`;
    manager.setConfig({ command: `${process.execPath} -e "${script}"`, extraEnv: {} });
    await manager.start();
    try {
      expect((await post()).status).toBe(400);
      expect(manager.getStatus().status).toBe('running');
    } finally {
      await manager.stop();
    }

    manager.setConfig({ extraEnv: tlsCfg.extraEnv });
    await manager.start();
    try {
      await Bun.sleep(150);
      const res = await post();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, reloaded: true, signal: 'SIGHUP' });
      await Bun.sleep(150);
      const lines = manager.getLogs().map((l) => l.line);
      expect(lines.some((l) => l.includes('SIGHUP'))).toBe(true);
      expect(lines.some((l) => l.includes('GOT_SIGHUP'))).toBe(true);
    } finally {
      await manager.stop();
      await handler.close();
      await ext.close();
    }
  });

  test('ServerControl Reload TLS, EnvVarsEditor 2.9.23 presets, and ConfigFormFields 2.9.23 label', async () => {
    const calls: string[] = [];
    const snap = Object.assign(
      { status: 'running' as const, generation: 1, configRevision: 1, pid: 99, exitCode: null },
      {
        startedAt: Date.now() - 1000,
        healthy: true,
        config: tlsCfg,
        runningConfig: tlsCfg,
        db: null,
      }
    );
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname } = new URL(String(input));
      calls.push(`${init?.method ?? 'GET'} ${pathname}`);
      if (pathname === '/control/status') return Promise.resolve(h.json(snap));
      if (pathname === '/control/reload-tls')
        return Promise.resolve(h.json({ ok: true, reloaded: true, signal: 'SIGHUP' }));
      return Promise.resolve(h.json(pathname === '/control/logs' ? { lines: [] } : { ok: true }));
    }) as typeof fetch;

    const sc = h.render(createElement(ServerControl));
    await h.settle(20);
    h.click(h.button(sc.host, 'Reload TLS'));
    await h.settle(15);
    expect(calls).toContain('POST /control/reload-tls');
    expect(sc.host.textContent).toContain('SIGHUP');

    const stoppedStatus = { ...snap, status: 'stopped' as const, runningConfig: null };
    const stoppedProps = Object.assign(
      { status: stoppedStatus, agentBase: 'http://127.0.0.1:6800', transitioning: false },
      { busy: null, onStart: noop, onStop: noop, onRestart: noop, onReloadTls: noop }
    );
    expect(h.render(createElement(StatusConsole, stoppedProps)).host.textContent).not.toContain(
      'Reload TLS'
    );

    const env = h.render(createElement(EnvVarsEditor, { value: {}, onChange: noop }));
    expect(env.host.textContent).not.toContain('METRICS_ENABLED');
    for (const k of words(
      'AUTH_TOKENS LOG_LEVEL METRICS_AUTH METRICS_MAX_QUEUES TLS_CERT_FILE TLS_KEY_FILE LOG_FORMAT CORS_ALLOW_ORIGIN BUNQUEUE_REMOVED_RESULT_RETENTION_MS SHUTDOWN_TIMEOUT_MS WORKER_TIMEOUT_MS LOCK_TIMEOUT_MS WEBHOOK_MAX_RETRIES BUNQUEUE_POSTGRES_LEASE_DURATION_MS'
    ))
      expect(env.host.textContent).toContain(k);

    const fProps = Object.assign(
      { value: cfg, httpPortText: '6790', tcpPortText: '6789', envKey: 1, busy: false },
      { onPatch: noop, onPortChange: noop }
    );
    const fields = h.render(createElement(ConfigFormFields, fProps));
    expect(fields.host.textContent).toContain('Bunqueue completed-history controls');
    expect(fields.host.textContent).not.toMatch(/\b2\.9\.3(?!\d)/);
  });
});
