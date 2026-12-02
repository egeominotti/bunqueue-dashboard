import { afterEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { resolveServerControlTarget } from '../agent/server';
import pkg from '../package.json';
import { parseServeCli } from '../scripts/serveCli';
import {
  buildBrowserOpenUrl,
  buildLoopbackOrigins,
  buildServeRuntimeEnv,
  formatBindError,
  formatBindUrl,
  formatInteractiveBanner,
  probeBrokerHealth,
  selectAvailablePort,
} from '../scripts/serveRuntime';

const servers: Array<ReturnType<typeof Bun.serve>> = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

describe('serveRuntime', () => {
  test('formats IPv4 and IPv6 bind URLs cleanly', () => {
    expect(formatBindUrl('127.0.0.1', 8080)).toBe('http://127.0.0.1:8080/');
    expect(formatBindUrl('::1', 8080)).toBe('http://[::1]:8080/');
    expect(formatBindUrl('[::1]', 8080)).toBe('http://[::1]:8080/');
    expect(formatBindUrl('127.0.0.1', 8080, '/ops')).toBe('http://127.0.0.1:8080/ops/');
  });

  test('normalizes wildcard and IPv6 hosts for browser open URLs', () => {
    expect(buildBrowserOpenUrl('0.0.0.0', 8080, '')).toBe('http://127.0.0.1:8080/');
    expect(buildBrowserOpenUrl('::', 8080, '')).toBe('http://[::1]:8080/');
    expect(buildBrowserOpenUrl('[::]', 8080, '')).toBe('http://[::1]:8080/');
    expect(buildBrowserOpenUrl('::1', 8080, '/ops')).toBe('http://[::1]:8080/ops/');
    expect(buildBrowserOpenUrl('127.0.0.1', 9000, '/internal/queue')).toBe(
      'http://127.0.0.1:9000/internal/queue/'
    );
  });

  test('selectAvailablePort shifts to a free port when fallback is allowed, handles [::1], and keeps explicit ports fixed', async () => {
    const busy = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () => new Response('ok'),
    });
    servers.push(busy);
    const busyPort = busy.port!;

    const shifted = await selectAvailablePort(busyPort, '127.0.0.1', { allowFallback: true });
    expect(shifted.port).toBeGreaterThan(busyPort);
    expect(shifted.fallbackFrom).toBe(busyPort);

    const fixed = await selectAvailablePort(busyPort, '127.0.0.1', { allowFallback: false });
    expect(fixed).toEqual({ port: busyPort });

    const ipv6Busy = Bun.serve({
      port: 0,
      hostname: '::1',
      fetch: () => new Response('ok'),
    });
    servers.push(ipv6Busy);
    const ipv6Shifted = await selectAvailablePort(ipv6Busy.port!, '[::1]', {
      allowFallback: true,
    });
    expect(ipv6Shifted.port).toBeGreaterThan(ipv6Busy.port!);
    expect(ipv6Shifted.fallbackFrom).toBe(ipv6Busy.port!);

    const avoided = await selectAvailablePort(44100, '127.0.0.1', {
      allowFallback: true,
      avoidPort: 44100,
    });
    expect(avoided.port).toBeGreaterThan(44100);
    expect(avoided.fallbackFrom).toBe(44100);
  });

  test('buildLoopbackOrigins includes only the resolved port and never an unrelated busy port', () => {
    const origins = buildLoopbackOrigins(8081, ['http://localhost:5273']);
    expect(origins).toContain('http://localhost:8081');
    expect(origins).toContain('http://127.0.0.1:8081');
    expect(origins).toContain('http://localhost:5273');
    expect(origins).not.toContain('http://localhost:8080');
    expect(origins).not.toContain('http://127.0.0.1:8080');
  });

  test('probeBrokerHealth reports connected for healthy /health and unreachable for closed ports', async () => {
    const healthy = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (req) =>
        new URL(req.url).pathname === '/health'
          ? Response.json({ status: 'healthy' })
          : new Response('not found', { status: 404 }),
    });
    servers.push(healthy);

    expect(await probeBrokerHealth(`http://127.0.0.1:${healthy.port}`, 500)).toBe('connected');
    expect(await probeBrokerHealth('http://127.0.0.1:1', 200)).toBe('unreachable');
  });

  test('formatInteractiveBanner renders URL, fallback note, broker status, mode, and warnings', () => {
    const unreachableBanner = formatInteractiveBanner({
      version: '1.1.3',
      dashboardUrl: 'http://127.0.0.1:8081/',
      apiUrl: 'http://localhost:6790',
      brokerState: 'unreachable',
      agentUrl: 'http://127.0.0.1:6800',
      managementMode: 'managed',
      portFallbackFrom: 8080,
      warnings: ['AGENT_TOKEN is unset; /agent returns 403 remotely'],
    });
    expect(unreachableBanner).toContain('v1.1.3');
    expect(unreachableBanner).toContain('http://127.0.0.1:8081/');
    expect(unreachableBanner).toContain('8080 was busy');
    expect(unreachableBanner).toContain('not reachable');
    expect(unreachableBanner).toContain('managed');
    expect(unreachableBanner).toContain('AGENT_TOKEN');

    const connectedBanner = formatInteractiveBanner({
      version: '1.1.3',
      dashboardUrl: 'http://127.0.0.1:8080/',
      apiUrl: 'http://localhost:6790',
      brokerState: 'connected',
      agentUrl: 'http://127.0.0.1:6800',
      managementMode: 'external',
      warnings: [],
    });
    expect(connectedBanner).toContain('connected');
    expect(connectedBanner).toContain('attach-only');
  });

  test('formatBindError turns EADDRINUSE into an actionable message and ignores other errors', () => {
    const addrInUse = Object.assign(new Error('Failed to start server. Is port 8080 in use?'), {
      code: 'EADDRINUSE',
    });
    const message = formatBindError(addrInUse, 'Dashboard', '127.0.0.1', 8080);
    expect(message).toContain('8080');
    expect(message).toContain('--port');
    expect(formatBindError(new Error('boom'), 'Dashboard', '127.0.0.1', 8080)).toBeNull();
  });

  test('scripts/serve.ts handles --help, --version, and invalid flags cleanly', async () => {
    const servePath = join(import.meta.dir, '..', 'scripts', 'serve.ts');
    const run = async (args: string[]) => {
      const child = Bun.spawn([process.execPath, servePath, ...args], {
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const [stdout, stderr, code] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      return { stdout, stderr, code };
    };

    const help = await run(['--help']);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('Usage: bunqueue-dashboard');

    const version = await run(['--version']);
    expect(version.code).toBe(0);
    expect(version.stdout.trim()).toBe(`bunqueue-dashboard ${pkg.version}`);

    const bad = await run(['--unknown-flag']);
    expect(bad.code).toBe(2);
    expect(bad.stderr.toLowerCase()).toContain('unknown option');
  });

  test('propagates CLI --url into external controlTarget when --attach is set', () => {
    const expectedUrl = 'http://127.0.0.1:7777';
    const parsed = parseServeCli(['--attach', '--url', expectedUrl], {
      BUNQUEUE_URL: 'http://127.0.0.1:6790',
    });
    expect(parsed.mode).toBe('serve');
    if (parsed.mode !== 'serve') return;

    const env = buildServeRuntimeEnv(parsed.config, {
      BUNQUEUE_URL: 'http://127.0.0.1:6790',
    });
    expect(resolveServerControlTarget(env)).toEqual({
      mode: 'external',
      url: expectedUrl,
    });
  });
});
