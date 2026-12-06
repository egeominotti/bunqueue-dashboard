import { afterEach, describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RESPONSE_SECURITY_HEADERS } from '../scripts/servePolicy';

const ROOT = join(import.meta.dir, '..');
const ENTRYPOINT = join(ROOT, 'docker', 'entrypoint.sh');
const CADDYFILE = readFileSync(join(ROOT, 'docker', 'Caddyfile'), 'utf8');
const CADDYFILE_PROXY = readFileSync(join(ROOT, 'docker', 'Caddyfile.proxy'), 'utf8');
const DOCKERFILE = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
const VARS = [
  'PORT',
  'DASHBOARD_READ_ONLY_MODE',
  'DASHBOARD_CONNECT_MODE',
  'DASHBOARD_METRICS_MODE',
  'DASHBOARD_METRICS_TOKEN',
  'DASHBOARD_CLIENT_CONFIG',
  'DASHBOARD_BROKER_ROUTES',
];
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Runs the real entrypoint with a stub `caddy` that records what Caddy would see. */
async function run(env: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'bq-docker-fleet-'));
  tempDirs.push(dir);
  const out = join(dir, 'caddy.env');
  // One NAME=base64(value) line per variable, so multi-line values survive.
  writeFileSync(
    join(dir, 'caddy'),
    `#!/bin/sh
{
  printf 'ARGS=%s\\n' "$(printf '%s' "$*" | base64 | tr -d '\\n')"
  for name in ${VARS.join(' ')}; do
    eval "value=\\\${$name:-}"
    printf '%s=%s\\n' "$name" "$(printf '%s' "$value" | base64 | tr -d '\\n')"
  done
} > "${out}"
`
  );
  chmodSync(join(dir, 'caddy'), 0o755);
  const proc = Bun.spawn(['/bin/sh', ENTRYPOINT], {
    env: { PATH: `${dir}:${process.env.PATH ?? '/usr/bin:/bin'}`, ...env },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stderr, exitCode] = await Promise.all([new Response(proc.stderr).text(), proc.exited]);
  if (!existsSync(out)) return { exitCode, stderr, caddy: null };
  const caddy: Record<string, string> = {};
  for (const line of readFileSync(out, 'utf8').split('\n').filter(Boolean)) {
    const eq = line.indexOf('=');
    caddy[line.slice(0, eq)] = Buffer.from(line.slice(eq + 1), 'base64').toString('utf8');
  }
  return { exitCode, stderr, caddy };
}

const PROXY = { BUNQUEUE_URL: 'http://bunqueue:6790' };

describe('Docker fleet, probes and metrics', () => {
  test('generates one read-only-gated route per server-managed broker and announces them', async () => {
    const res = await run({
      ...PROXY,
      DASHBOARD_READ_ONLY: '1',
      DASHBOARD_BROKERS: ' eu=http://bq-eu:6790/ , us-east=https://[::1]:8443 ',
    });
    expect(res.exitCode).toBe(0);
    expect(res.caddy?.ARGS).toContain('/etc/caddy/Caddyfile.proxy');
    expect(res.caddy?.DASHBOARD_BROKER_ROUTES).toBe(
      'handle_path /brokers/eu/* {\nimport read-only-on\nimport upstream http://bq-eu:6790\n}\n' +
        'handle_path /brokers/us-east/* {\nimport read-only-on\nimport upstream https://[::1]:8443\n}\n'
    );
    expect(JSON.parse(res.caddy?.DASHBOARD_CLIENT_CONFIG ?? '')).toEqual({
      ok: true,
      readOnly: true,
      directBrokers: false,
      brokers: [
        { id: 'eu', baseUrl: '/brokers/eu' },
        { id: 'us-east', baseUrl: '/brokers/us-east' },
      ],
    });
    expect(res.caddy?.DASHBOARD_CONNECT_MODE).toBe('self');
  });

  test.each([
    [{}, 'open', true],
    [{ DASHBOARD_READ_ONLY: '1' }, 'self', false],
    [{ DASHBOARD_BROKERS: 'eu=http://a:1' }, 'self', false],
    [{ DASHBOARD_BROKERS: 'eu=http://a:1', DASHBOARD_ALLOW_DIRECT_BROKERS: 'true' }, 'open', true],
    [{ DASHBOARD_ALLOW_DIRECT_BROKERS: '0' }, 'self', false],
  ])('restricts browser connections for %p', async (env, mode, direct) => {
    const res = await run({ ...PROXY, ...(env as Record<string, string>) });
    expect(res.caddy?.DASHBOARD_CONNECT_MODE).toBe(mode);
    expect(JSON.parse(res.caddy?.DASHBOARD_CLIENT_CONFIG ?? '').directBrokers).toBe(direct);
  });

  test.each([
    [{ DASHBOARD_BROKERS: 'eu=http://a:1' }, 'needs BUNQUEUE_URL'],
    [{ ...PROXY, DASHBOARD_BROKERS: 'EU=http://a:1' }, 'Invalid DASHBOARD_BROKERS entry'],
    [{ ...PROXY, DASHBOARD_BROKERS: 'http://a:1' }, 'Invalid DASHBOARD_BROKERS entry'],
    [
      { ...PROXY, DASHBOARD_BROKERS: 'eu=http://a:1 { respond 200 }' },
      'DASHBOARD_BROKERS URL for eu',
    ],
    [{ ...PROXY, DASHBOARD_BROKERS: 'eu=http://a:1/x' }, 'DASHBOARD_BROKERS URL for eu'],
    [{ ...PROXY, DASHBOARD_BROKERS: 'eu=http://a:1,eu=http://b:1' }, 'twice'],
    [{ ...PROXY, DASHBOARD_BROKERS: 'eu=http://a:1\nus=http://b:1' }, 'line breaks'],
    [{ ...PROXY, DASHBOARD_BROKERS: '*=http://a:1' }, 'Invalid DASHBOARD_BROKERS entry'],
    [
      {
        ...PROXY,
        DASHBOARD_BROKERS: Array.from({ length: 33 }, (_, i) => `b${i}=http://h:1`).join(','),
      },
      'more than 32',
    ],
    [{ ...PROXY, DASHBOARD_ALLOW_DIRECT_BROKERS: 'perhaps' }, 'DASHBOARD_ALLOW_DIRECT_BROKERS'],
    [{ PORT: '0' }, 'Invalid PORT'],
    [{ PORT: '70000' }, 'Invalid PORT'],
    [{ PORT: '80 { }' }, 'Invalid PORT'],
    [{ DASHBOARD_METRICS_TOKEN: 'short' }, 'DASHBOARD_METRICS_TOKEN'],
    [{ DASHBOARD_METRICS_TOKEN: 'has"quote-and-more-chars' }, 'DASHBOARD_METRICS_TOKEN'],
    [{ DASHBOARD_METRICS_TOKEN: 'wild*card-and-more-chars' }, 'DASHBOARD_METRICS_TOKEN'],
  ])('fails closed on %p', async (env, message) => {
    const res = await run(env as Record<string, string>);
    expect(res.exitCode).toBe(1);
    expect(res.stderr).toContain(message);
    expect(res.caddy).toBeNull();
  });

  test('sets the listen port and metrics mode in both static and proxy modes', async () => {
    const statik = await run({
      PORT: '08080',
      DASHBOARD_METRICS_TOKEN: ' scrape-token-0123456789 ',
    });
    expect(statik.caddy?.ARGS).toContain('/etc/caddy/Caddyfile ');
    expect(statik.caddy?.PORT).toBe('8080');
    expect(statik.caddy?.DASHBOARD_METRICS_MODE).toBe('on');
    expect(statik.caddy?.DASHBOARD_METRICS_TOKEN).toBe('scrape-token-0123456789');
    const proxy = await run(PROXY);
    expect(proxy.caddy?.PORT).toBe('80');
    expect(proxy.caddy?.DASHBOARD_METRICS_MODE).toBe('off');
    expect(proxy.caddy?.DASHBOARD_BROKER_ROUTES).toBe('');
  });

  test('both Caddyfiles serve probes and token-gated metrics on the configurable port', () => {
    for (const cfg of [CADDYFILE, CADDYFILE_PROXY]) {
      expect(cfg).toContain(':{$PORT:80} {');
      expect(cfg).toContain('handle /-/healthz {');
      expect(cfg).toContain('handle /-/readyz {');
      expect(cfg).toContain('import metrics-{$DASHBOARD_METRICS_MODE:off}');
      expect(cfg).toContain('@denied not header Authorization "Bearer {$DASHBOARD_METRICS_TOKEN}"');
      expect(cfg).toContain('(metrics-off) {');
    }
  });

  test('the proxy Caddyfile wires brokers, client config and restricted connections', () => {
    expect(CADDYFILE_PROXY).toContain('{$DASHBOARD_BROKER_ROUTES}');
    expect(CADDYFILE_PROXY).toContain('respond `{$DASHBOARD_CLIENT_CONFIG}` 200');
    expect(CADDYFILE_PROXY).toContain('`{"ok":false,"error":"Unknown broker"}` 404');
    expect(CADDYFILE_PROXY).toContain('import connect-{$DASHBOARD_CONNECT_MODE:open}');
    const base = RESPONSE_SECURITY_HEADERS['Content-Security-Policy'];
    expect(CADDYFILE_PROXY).toContain(`Content-Security-Policy "${base}; connect-src 'self'"`);
  });

  test('the image drops the file capability, validates broker routes and probes /-/healthz', () => {
    expect(DOCKERFILE).toContain('setcap -r /usr/bin/caddy');
    expect(DOCKERFILE).toContain('DASHBOARD_BROKER_ROUTES=');
    expect(DOCKERFILE).toContain('http://127.0.0.1:${PORT:-80}/-/healthz');
  });
});
