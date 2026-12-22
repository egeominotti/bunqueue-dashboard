import { afterEach, describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isMutatingRequest, READ_ONLY_ERROR } from '../shared/governancePolicy';

const ROOT = join(import.meta.dir, '..');
const ENTRYPOINT = join(ROOT, 'docker', 'entrypoint.sh');
const CADDYFILE = join(ROOT, 'docker', 'Caddyfile');
const CADDYFILE_PROXY = join(ROOT, 'docker', 'Caddyfile.proxy');
const DOCKERFILE = join(ROOT, 'Dockerfile');
const DOCKER_YML = join(ROOT, '.github', 'workflows', 'docker.yml');
const COMPOSE = join(ROOT, 'docker-compose.yml');

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function createStubBinDir(): { binDir: string; logFile: string } {
  const dir = mkdtempSync(join(tmpdir(), 'bq-docker-entry-'));
  tempDirs.push(dir);
  const logFile = join(dir, 'caddy-invocation.txt');
  const stub = join(dir, 'caddy');
  writeFileSync(
    stub,
    `#!/bin/sh
printf 'ARGS=%s\\nBUNQUEUE_URL=%s\\nREAD_ONLY_MODE=%s\\n' "$*" "\${BUNQUEUE_URL:-}" "\${DASHBOARD_READ_ONLY_MODE:-}" > "${logFile}"
`
  );
  chmodSync(stub, 0o755);
  return { binDir: dir, logFile };
}

async function runEntrypoint(args: string[], env: Record<string, string | undefined>) {
  const { binDir, logFile } = createStubBinDir();
  const childEnv: Record<string, string> = {
    PATH: `${binDir}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  };
  for (const [k, v] of Object.entries(env)) {
    if (v !== undefined) childEnv[k] = v;
  }
  const proc = Bun.spawn(['/bin/sh', ENTRYPOINT, ...args], {
    cwd: ROOT,
    env: childEnv,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  const caddyLog = existsSync(logFile) ? readFileSync(logFile, 'utf8') : null;
  return { stdout, stderr, exitCode, caddyLog };
}

describe('Docker entrypoint and proxy configuration', () => {
  test('docker/entrypoint.sh passes POSIX sh syntax check', async () => {
    const proc = Bun.spawn(['/bin/sh', '-n', ENTRYPOINT], { stdout: 'pipe', stderr: 'pipe' });
    expect(await proc.exited).toBe(0);
  });

  test.each([undefined, '', '   '])(
    'uses static /etc/caddy/Caddyfile when BUNQUEUE_URL is %p',
    async (value) => {
      const res = await runEntrypoint([], { BUNQUEUE_URL: value });
      expect(res.exitCode).toBe(0);
      expect(res.caddyLog).toContain('ARGS=run --config /etc/caddy/Caddyfile --adapter caddyfile');
    }
  );

  test.each([
    ['http://bunqueue:6790', 'http://bunqueue:6790'],
    ['http://bunqueue:6790/', 'http://bunqueue:6790'],
    ['https://queue.example.com:8443', 'https://queue.example.com:8443'],
    ['http://[::1]:6790/', 'http://[::1]:6790'],
  ])('selects Caddyfile.proxy and normalizes valid BUNQUEUE_URL %s', async (input, expected) => {
    const res = await runEntrypoint([], { BUNQUEUE_URL: input });
    expect(res.exitCode).toBe(0);
    expect(res.caddyLog).toContain(
      'ARGS=run --config /etc/caddy/Caddyfile.proxy --adapter caddyfile'
    );
    expect(res.caddyLog).toContain(`BUNQUEUE_URL=${expected}`);
  });

  test.each([
    'http://bunqueue:6790/path',
    'http://bunqueue:6790 { respond 200 }',
    'http://bunqueue:6790\nrespond 200',
    'http://bunqueue:99999',
    'http://bunqueue:0',
    'file:///etc/passwd',
    'ftp://bunqueue:6790',
    'bunqueue:6790',
  ])('rejects invalid BUNQUEUE_URL %p without invoking caddy', async (badUrl) => {
    const res = await runEntrypoint([], { BUNQUEUE_URL: badUrl });
    expect(res.exitCode).toBe(1);
    expect(res.stderr).toContain('BUNQUEUE_URL');
    expect(res.caddyLog).toBeNull();
  });

  test.each([
    [undefined, 'off'],
    ['', 'off'],
    ['0', 'off'],
    ['false', 'off'],
    ['1', 'on'],
    ['TRUE', 'on'],
    [' yes ', 'on'],
    ['on', 'on'],
  ])('resolves DASHBOARD_READ_ONLY=%p to the %s Caddy policy', async (value, mode) => {
    const res = await runEntrypoint([], {
      BUNQUEUE_URL: 'http://bunqueue:6790',
      DASHBOARD_READ_ONLY: value,
    });
    expect(res.exitCode).toBe(0);
    expect(res.caddyLog).toContain(`READ_ONLY_MODE=${mode}`);
  });

  test.each(['maybe', 'enabled', '2'])(
    'refuses to start with an ambiguous DASHBOARD_READ_ONLY=%p',
    async (value) => {
      const res = await runEntrypoint([], { DASHBOARD_READ_ONLY: value });
      expect(res.exitCode).toBe(1);
      expect(res.stderr).toContain('DASHBOARD_READ_ONLY');
      expect(res.caddyLog).toBeNull();
    }
  );

  test('the proxy Caddyfile blocks the same changes as the shared governance policy', () => {
    const proxyCaddy = readFileSync(CADDYFILE_PROXY, 'utf8');
    expect(proxyCaddy).toContain('import read-only-{$DASHBOARD_READ_ONLY_MODE:off}');
    expect(proxyCaddy).toContain('(read-only-off) {');
    const block = proxyCaddy.slice(proxyCaddy.indexOf('(read-only-on) {'));
    expect(block).toContain('method POST PUT PATCH DELETE');
    expect(block).toContain('not path /jobs/*/wait');
    expect(block).toContain(`"error":"${READ_ONLY_ERROR}","readOnly":true`);
    expect(proxyCaddy).toContain('log_skip @reads');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(isMutatingRequest('api', method, '/queues/orders/pause')).toBe(true);
    }
    expect(isMutatingRequest('api', 'POST', '/jobs/j1/wait')).toBe(false);
  });

  test('executes custom command arguments directly without invoking caddy', async () => {
    const res = await runEntrypoint(['/bin/echo', 'hello-container'], {});
    expect(res.exitCode).toBe(0);
    expect(res.stdout.trim()).toBe('hello-container');
    expect(res.caddyLog).toBeNull();
  });

  test('the proxy Caddyfile drops only an Origin equal to the requested host', () => {
    // Bunqueue refuses a change with an unknown Origin. Dropping every Origin
    // would also switch off its protection against cross-site pages.
    const caddyfile = readFileSync(CADDYFILE_PROXY, 'utf8');
    expect(caddyfile).toContain(
      '@same-origin expression `{http.request.header.Origin} in ["http://" + {http.request.hostport}, "https://" + {http.request.hostport}]`'
    );
    expect(caddyfile.match(/\s-Origin$/gm)).toHaveLength(1);
    expect(caddyfile).toContain('request_header @same-origin -Origin');
  });

  test('Caddyfiles, Dockerfile, and docker-compose.yml enforce production invariants', () => {
    const baseCaddy = readFileSync(CADDYFILE, 'utf8');
    const proxyCaddy = readFileSync(CADDYFILE_PROXY, 'utf8');
    const dockerfile = readFileSync(DOCKERFILE, 'utf8');
    const compose = readFileSync(COMPOSE, 'utf8');

    for (const cfg of [baseCaddy, proxyCaddy]) {
      expect(cfg).toContain('admin off');
      expect(cfg).toContain('auto_https off');
      expect(cfg).toContain('persist_config off');
      expect(cfg).toContain('X-Frame-Options "DENY"');
      expect(cfg).toContain('X-Content-Type-Options "nosniff"');
    }

    expect(proxyCaddy).toContain('handle_path /api/*');
    expect(proxyCaddy).toContain('import upstream {$BUNQUEUE_URL}');
    expect(proxyCaddy).toContain('reverse_proxy {args[0]}');
    expect(proxyCaddy).toContain('flush_interval -1');
    expect(proxyCaddy).toContain('header_up Host {upstream_hostport}');
    expect(proxyCaddy).toContain('header_up -Cookie');

    expect(dockerfile).toContain('caddy validate --config /etc/caddy/Caddyfile');
    expect(dockerfile).toContain('caddy validate --config /etc/caddy/Caddyfile.proxy');
    expect(dockerfile).toContain('ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]');

    expect(compose).toContain('ghcr.io/egeominotti/bunqueue:latest');
    expect(compose).toContain('ghcr.io/egeominotti/bunqueue-dashboard:latest');
    expect(compose).toContain('127.0.0.1:');
    expect(compose).toContain('BUNQUEUE_URL: http://bunqueue:6790');
    expect(compose).toContain('read_only: true');

    const dockerWorkflow = readFileSync(DOCKER_YML, 'utf8');
    expect(dockerWorkflow).toContain('Resolve package version for main releases');
    expect(dockerWorkflow).toContain(
      "type=raw,value=latest,enable=${{ github.ref == 'refs/heads/main' && steps.pkg.outputs.stable == 'true' }}"
    );
    expect(dockerWorkflow).toContain('type=raw,value=${{ steps.pkg.outputs.version }}');
    expect(dockerWorkflow).toContain('type=raw,value=${{ steps.pkg.outputs.minor }}');
    expect(dockerWorkflow).toContain(
      "cancel-in-progress: ${{ github.event_name == 'pull_request' }}"
    );
    expect(dockerWorkflow).toContain('Container smoke test');
  });
});
