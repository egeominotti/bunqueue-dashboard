import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  cleanUpInstallers,
  currentPlatformSuffix,
  INSTALL_SH,
  makeTempDir,
  pathWithoutXz,
  readInstalledBinary,
  ROOT,
  runInstaller,
  sha256,
  startMockReleaseServer,
  tarXz,
} from './install-scripts.helpers';

const INSTALL_PS1 = join(ROOT, 'install.ps1');
const PAGES_YML = join(ROOT, '.github', 'workflows', 'pages.yml');

afterEach(cleanUpInstallers);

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
    expect(fresh.stdout).toContain('bunqueue-dashboard --open');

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

  test.each([
    ['the smallest download', '.tar.xz', () => process.env.PATH ?? '/usr/bin:/bin'],
    ['gzip on a system that cannot open xz', '.gz', pathWithoutXz],
  ])('picks %s and skips it when already up to date', async (_, extension, path) => {
    const installDir = makeTempDir('bq-install-packed-');
    const payload = `#!/bin/sh\n${'# padding\n'.repeat(500)}echo v1.9.0\n`;
    const requests: string[] = [];
    const env = {
      PATH: path(),
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: startMockReleaseServer({
        v190Payload: payload,
        v191Payload: 'unused',
        packed190: { '.gz': gzipSync(payload), '.tar.xz': tarXz(payload) },
        requests,
      }),
    };
    const asset = `bunqueue-dashboard-v1.9.0-${currentPlatformSuffix()}`;
    const first = await runInstaller(['--dir', installDir], env);
    expect(first.stderr).toBe('');
    expect(first.exitCode).toBe(0);
    const installed = readInstalledBinary(join(installDir, 'bunqueue-dashboard'));
    expect(installed.content).toBe(payload);
    expect(installed.mode & 0o777).toBe(0o755);
    expect(readdirSync(installDir)).toEqual(['bunqueue-dashboard']);
    expect(requests).toEqual(['latest', 'SHA256SUMS', `${asset}${extension}`]);

    requests.length = 0;
    const again = await runInstaller(['--dir', installDir], env);
    expect(again.exitCode).toBe(0);
    expect(again.stdout).toContain('already up to date');
    expect(requests).toEqual(['latest', 'SHA256SUMS']);
  });

  test('rejects a compressed download that does not match its checksum', async () => {
    const installDir = makeTempDir('bq-install-gzip-bad-');
    const asset = `bunqueue-dashboard-v1.9.0-${currentPlatformSuffix()}`;
    const res = await runInstaller(['--dir', installDir], {
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: startMockReleaseServer({
        v190Payload: 'good',
        v191Payload: 'unused',
        packed190: { '.gz': gzipSync('tampered') },
        v190Checksums: `${sha256('good')}  ${asset}\n${'0'.repeat(64)}  ${asset}.gz\n`,
      }),
    });
    expect(res.exitCode).toBe(1);
    expect(res.stderr.toLowerCase()).toContain('checksum');
    expect(readdirSync(installDir)).toEqual([]);
  });

  test.each([
    ['/bin/zsh', '.zshrc', 'export PATH='],
    ['/usr/bin/fish', '.config/fish/conf.d/bunqueue-dashboard.fish', 'fish_add_path'],
    ['/bin/dash', '.profile', 'export PATH='],
  ])('%s: puts the command on PATH once and uninstall takes it back', async (shell, file, line) => {
    const home = makeTempDir('bq-install-home-');
    const installDir = join(home, 'my bin');
    const profile = join(home, file);
    const own = 'alias mine=1';
    if (!shell.endsWith('fish')) writeFileSync(profile, own);
    const env = {
      HOME: home,
      SHELL: shell,
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: startMockReleaseServer({
        v190Payload: 'one',
        v191Payload: 'two',
      }),
    };
    expect((await runInstaller(['--dir', installDir], env)).stdout).toContain(file);
    await runInstaller(['--dir', installDir, '--version', '1.9.1'], env);
    const written = readFileSync(profile, 'utf8');
    expect(written.split(line)).toHaveLength(2);
    expect(written).toContain(installDir);

    expect((await runInstaller(['--dir', installDir, '--uninstall'], env)).exitCode).toBe(0);
    if (shell.endsWith('fish')) expect(existsSync(profile)).toBe(false);
    else expect(readFileSync(profile, 'utf8').trim()).toBe(own);
  });

  test('never writes a relative folder or shell syntax to the profile', async () => {
    const home = makeTempDir('bq-install-home-');
    const env = {
      HOME: home,
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: startMockReleaseServer({
        v190Payload: 'one',
        v191Payload: 'two',
      }),
    };
    const odd = join(home, 'a$(touch pwned)b');
    expect((await runInstaller(['--dir', odd], env)).exitCode).toBe(0);
    expect(existsSync(join(odd, 'bunqueue-dashboard'))).toBe(true);
    expect(existsSync(join(home, '.zshrc'))).toBe(false);

    expect((await runInstaller(['--dir', './bin'], env, home)).exitCode).toBe(0);
    expect(readFileSync(join(home, '.zshrc'), 'utf8')).toMatch(/PATH="\/.*\/bin:/);
  });

  test('leaves the shell profile alone when asked, or when PATH already has the folder', async () => {
    const home = makeTempDir('bq-install-home-');
    const installDir = join(home, 'bin');
    const env = {
      HOME: home,
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: startMockReleaseServer({
        v190Payload: 'one',
        v191Payload: 'two',
      }),
    };
    const manual = await runInstaller(['--dir', installDir, '--no-modify-path'], env);
    expect(manual.stdout).toContain(`export PATH="${installDir}:$PATH"`);
    const present = { ...env, PATH: `${installDir}:${process.env.PATH}` };
    expect(
      (await runInstaller(['--dir', installDir, '--version', 'v1.9.1'], present)).exitCode
    ).toBe(0);
    expect(readdirSync(home)).toEqual(['bin']);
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
    expect(ps1).toContain('GZipStream');
    expect(ps1).toContain('NoStart');
    expect(ps1).not.toContain('api.github.com');
  });

  test('pages.yml publishes install.sh and install.ps1 at the Pages root', () => {
    const pages = readFileSync(PAGES_YML, 'utf8');
    expect(pages).toContain('install.sh');
    expect(pages).toContain('install.ps1');
  });
});
