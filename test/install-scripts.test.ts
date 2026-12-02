import { afterEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fstatSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const INSTALL_SH = join(ROOT, 'install.sh');
const INSTALL_PS1 = join(ROOT, 'install.ps1');
const PAGES_YML = join(ROOT, '.github', 'workflows', 'pages.yml');

const servers: Array<ReturnType<typeof Bun.serve>> = [];
const tempDirs: string[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

function currentPlatformSuffix(): string {
  const os = process.platform === 'darwin' ? 'darwin' : 'linux';
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  return `${os}-${arch}`;
}

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function runInstaller(args: string[], env: Record<string, string>) {
  const proc = Bun.spawn(['/bin/sh', INSTALL_SH, ...args], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      HOME: env.HOME ?? tmpdir(),
      ...env,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, exitCode };
}

function startMockReleaseServer(options: {
  latestLocation?: string;
  v190Payload: string;
  v191Payload: string;
  v190Checksums?: string;
  v191Checksums?: string;
}) {
  const suffix = currentPlatformSuffix();
  const asset190 = `bunqueue-dashboard-v1.9.0-${suffix}`;
  const asset191 = `bunqueue-dashboard-v1.9.1-${suffix}`;
  const sums190 = options.v190Checksums ?? `${sha256(options.v190Payload)}  ${asset190}\n`;
  const sums191 = options.v191Checksums ?? `${sha256(options.v191Payload)}  ${asset191}\n`;

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(req) {
      const { pathname } = new URL(req.url);
      if (pathname === '/releases/latest') {
        return new Response(null, {
          status: 302,
          headers: { location: options.latestLocation ?? '/releases/tag/v1.9.0' },
        });
      }
      if (pathname.startsWith('/releases/tag/')) return new Response('ok');
      if (pathname === `/releases/download/v1.9.0/${asset190}`) {
        return new Response(options.v190Payload);
      }
      if (pathname === '/releases/download/v1.9.0/SHA256SUMS') return new Response(sums190);
      if (pathname === `/releases/download/v1.9.1/${asset191}`) {
        return new Response(options.v191Payload);
      }
      if (pathname === '/releases/download/v1.9.1/SHA256SUMS') return new Response(sums191);
      return new Response('not found', { status: 404 });
    },
  });
  servers.push(server);
  return `http://127.0.0.1:${server.port}/releases`;
}

function readInstalledBinary(path: string): { content: string; mode: number } {
  const fd = openSync(path, 'r');
  try {
    return {
      content: readFileSync(fd, 'utf8'),
      mode: fstatSync(fd).mode,
    };
  } finally {
    closeSync(fd);
  }
}

describe('production native installers', () => {
  test('install.sh passes POSIX sh syntax check and avoids non-portable mawk regex intervals', async () => {
    const proc = Bun.spawn(['/bin/sh', '-n', INSTALL_SH], { stdout: 'pipe', stderr: 'pipe' });
    expect(await proc.exited).toBe(0);
    const source = readFileSync(INSTALL_SH, 'utf8');
    expect(source).not.toMatch(/\{64\}/);
  });

  test('resolves latest via 302 redirect, verifies SHA-256, installs atomically without executing binary, upgrades, and uninstalls', async () => {
    const installDir = makeTempDir('bq-install-dir-');
    const markerPath = join(installDir, 'must-not-run');
    const v190 = `#!/bin/sh\ntouch "${markerPath}"\necho v1.9.0\n`;
    const v191 = '#!/bin/sh\necho v1.9.1\n';
    const baseUrl = startMockReleaseServer({ v190Payload: v190, v191Payload: v191 });

    const fresh = await runInstaller(['--dir', installDir], {
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: baseUrl,
    });
    expect(fresh.exitCode).toBe(0);
    expect(fresh.stdout).toContain('v1.9.0');
    expect(fresh.stdout).toContain('export PATH=');

    const binPath = join(installDir, 'bunqueue-dashboard');
    const installed = readInstalledBinary(binPath);
    expect(installed.content).toBe(v190);
    expect(installed.mode & 0o111).toBeGreaterThan(0);
    expect(existsSync(markerPath)).toBe(false);
    expect(readdirSync(installDir)).toEqual(['bunqueue-dashboard']);

    const upgrade = await runInstaller(['--dir', installDir, '--version', 'v1.9.1'], {
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: baseUrl,
    });
    expect(upgrade.exitCode).toBe(0);
    expect(readInstalledBinary(binPath).content).toBe(v191);
    expect(readdirSync(installDir)).toEqual(['bunqueue-dashboard']);

    const uninstall = await runInstaller(['--dir', installDir, '--uninstall'], {});
    expect(uninstall.exitCode).toBe(0);
    expect(existsSync(binPath)).toBe(false);

    const uninstallAgain = await runInstaller(['--dir', installDir, '--uninstall'], {});
    expect(uninstallAgain.exitCode).toBe(0);
  });

  test('fails closed on SHA-256 mismatch and preserves existing binary', async () => {
    const installDir = makeTempDir('bq-install-badhash-');
    const suffix = currentPlatformSuffix();
    const asset190 = `bunqueue-dashboard-v1.9.0-${suffix}`;
    const asset191 = `bunqueue-dashboard-v1.9.1-${suffix}`;
    const goodPayload = '#!/bin/sh\necho good\n';
    const baseUrl = startMockReleaseServer({
      v190Payload: goodPayload,
      v191Payload: '#!/bin/sh\necho tampered\n',
      v190Checksums: `${sha256(goodPayload)}  ${asset190}\n`,
      v191Checksums: `${'0'.repeat(64)}  ${asset191}\n`,
    });

    const first = await runInstaller(['--dir', installDir], {
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: baseUrl,
    });
    expect(first.exitCode).toBe(0);

    const tampered = await runInstaller(['--dir', installDir, '--version', 'v1.9.1'], {
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: baseUrl,
    });
    expect(tampered.exitCode).not.toBe(0);
    expect(tampered.stderr.toLowerCase()).toContain('checksum');
    expect(readFileSync(join(installDir, 'bunqueue-dashboard'), 'utf8')).toBe(goodPayload);
    expect(readdirSync(installDir)).toEqual(['bunqueue-dashboard']);
  });

  test('fails closed when SHA256SUMS omits the platform asset', async () => {
    const installDir = makeTempDir('bq-install-missing-sum-');
    const baseUrl = startMockReleaseServer({
      v190Payload: 'binary',
      v191Payload: 'binary',
      v190Checksums: `${'a'.repeat(64)}  bunqueue-dashboard-v1.9.0-other-arch\n`,
    });

    const res = await runInstaller(['--dir', installDir], {
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: baseUrl,
    });
    expect(res.exitCode).toBe(1);
    expect(res.stderr.toLowerCase()).toContain('sha256sums');
    expect(readdirSync(installDir)).toEqual([]);
  });

  test.each(['/releases/tag/v1.0.0/../../evil', '/releases/tag/not-a-tag'])(
    'rejects hostile latest redirect %s with zero writes',
    async (badLocation) => {
      const installDir = makeTempDir('bq-install-badtag-');
      const baseUrl = startMockReleaseServer({
        latestLocation: badLocation,
        v190Payload: 'binary',
        v191Payload: 'binary',
      });

      const res = await runInstaller(['--dir', installDir], {
        BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: baseUrl,
      });
      expect(res.exitCode).toBe(1);
      expect(res.stderr.toLowerCase()).toContain('tag');
      expect(readdirSync(installDir)).toEqual([]);
    }
  );

  test('rejects multiline --version values and non-loopback userinfo base URLs', async () => {
    const installDir = makeTempDir('bq-install-multiline-');
    const multiline = await runInstaller(['--dir', installDir, '--version', 'v1.9.0\nevil'], {
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: 'http://127.0.0.1:1/releases',
    });
    expect(multiline.exitCode).toBe(1);
    expect(multiline.stderr.toLowerCase()).toContain('tag');
    expect(readdirSync(installDir)).toEqual([]);

    const spoofedBase = await runInstaller(['--dir', installDir, '--version', 'v1.9.0'], {
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: 'http://127.0.0.1:80@evil.example/releases',
    });
    expect(spoofedBase.exitCode).toBe(1);
    expect(spoofedBase.stderr.toLowerCase()).toContain('https');
    expect(readdirSync(installDir)).toEqual([]);
  });

  test('install.ps1 enforces strict mode, TLS 1.2, SHA-256, tag validation, HTTPS base URL, and no GitHub API calls', () => {
    const ps1 = readFileSync(INSTALL_PS1, 'utf8');
    expect(ps1).toContain('Set-StrictMode -Version Latest');
    expect(ps1).toContain('Tls12');
    expect(ps1).toContain('Get-FileHash');
    expect(ps1).toContain('SHA256');
    expect(ps1).toContain('NoModifyPath');
    expect(ps1).toContain('Uninstall');
    expect(ps1).toContain('(?:[?#].*)?$');
    expect(ps1).toContain('Release base URL must use https://');
    expect(ps1).not.toContain('api.github.com');
  });

  test('pages.yml publishes install.sh and install.ps1 at the Pages root', () => {
    const pages = readFileSync(PAGES_YML, 'utf8');
    expect(pages).toContain('install.sh');
    expect(pages).toContain('install.ps1');
  });
});
