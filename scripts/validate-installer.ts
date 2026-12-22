/**
 * Installs a built executable with the real installer of this platform, updates it
 * with `bunqueue-dashboard update`, and uninstalls it, against a local release server.
 *
 * Usage: bun scripts/validate-installer.ts <native-binary>
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, chmod, copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import pkg from '../package.json';
import { releaseAsset } from './selfUpdate';

const binary = process.argv[2];
if (!binary) throw new Error('Usage: bun scripts/validate-installer.ts <native-binary>');
const windows = process.platform === 'win32';
const root = resolve(import.meta.dir, '..');
const scratch = await mkdtemp(join(tmpdir(), 'bq-installer-'));
const home = join(scratch, 'home');
const installDir = join(home, 'bin');
const installed = join(installDir, windows ? 'bunqueue-dashboard.exe' : 'bunqueue-dashboard');
const program = await readFile(resolve(binary));
const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const packed: Record<string, Uint8Array<ArrayBuffer>> = { '.gz': gzipSync(program, { level: 1 }) };
if (!windows) packed['.tar.xz'] = await tarXz();
const downloads: string[] = [];

/** Fast compression: what matters here is the format, not the size. */
async function tarXz(): Promise<Uint8Array<ArrayBuffer>> {
  await copyFile(resolve(binary!), join(scratch, 'bunqueue-dashboard'));
  await chmod(join(scratch, 'bunqueue-dashboard'), 0o755);
  const fast = process.platform === 'darwin' ? ['--options', 'compression-level=1'] : [];
  const tar = Bun.spawnSync(['tar', '-cJf', 'packed', ...fast, 'bunqueue-dashboard'], {
    cwd: scratch,
    env: { ...process.env, XZ_OPT: '-1', COPYFILE_DISABLE: '1' },
  });
  if (!tar.success) throw new Error(`tar failed: ${tar.stderr}`);
  return readFile(join(scratch, 'packed'));
}

let latest = `v${pkg.version}`;
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/releases/latest') {
      return new Response(null, { status: 302, headers: { location: `/releases/tag/${latest}` } });
    }
    const asset = releaseAsset(latest, process.platform, process.arch);
    const base = `/releases/download/${latest}`;
    if (pathname === `${base}/SHA256SUMS`) {
      const sums = Object.entries(packed).map(([ext, data]) => `${sha256(data)}  ${asset}${ext}\n`);
      return new Response(`${sha256(program)}  ${asset}\n${sums.join('')}`);
    }
    const extension = pathname.slice(`${base}/${asset}`.length);
    const data = pathname === `${base}/${asset}${extension}` ? packed[extension] : undefined;
    if (!data) return new Response('not found', { status: 404 });
    downloads.push(extension);
    return new Response(data);
  },
});

async function run(command: string[]): Promise<string> {
  const child = Bun.spawn(command, {
    cwd: scratch,
    env: {
      ...process.env,
      HOME: home,
      SHELL: '/bin/sh',
      CI: '1',
      BUNQUEUE_DASHBOARD_RELEASE_BASE_URL: `http://127.0.0.1:${server.port}/releases`,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`${command.join(' ')} exited ${code}\n${out}\n${err}`);
  return out;
}

function expectText(output: string, text: string): void {
  if (!output.includes(text)) throw new Error(`Expected "${text}" in:\n${output}`);
}

// The Windows installer would edit the PATH of the real user, so CI leaves that part out.
const installer = (...args: string[]) =>
  windows
    ? ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'install.ps1')]
        .concat('-InstallDir', installDir, '-NoModifyPath', ...args)
    : ['/bin/sh', join(root, 'install.sh'), '--dir', installDir, ...args];

try {
  await mkdir(home);
  expectText(await run(installer()), 'Checksum verified');
  expectText(await run([installed, '--version']), pkg.version);
  expectText(await run(installer()), 'already up to date');
  expectText(await run([installed, 'update']), 'up to date');

  latest = 'v999.0.0';
  expectText(await run([installed, 'update']), 'Updated from');
  if (sha256(await readFile(installed)) !== sha256(program)) throw new Error('Update wrote other bytes');
  expectText(await run([installed, '--version']), pkg.version);

  // Upgrading over a damaged file with the installer also ends with the released program.
  await appendFile(installed, 'x');
  expectText(await run(installer()), 'Restart the dashboard');
  expectText(await run([installed, '--version']), pkg.version);

  await run(installer(windows ? '-Uninstall' : '--uninstall'));
  if (existsSync(installed)) throw new Error('Uninstall left the program behind');
  // Installed, updated twice (the second time over the damaged file), each in its own format.
  const expected = windows ? '.gz .gz .gz' : '.tar.xz .gz .tar.xz';
  if (downloads.join(' ') !== expected) throw new Error(`Downloaded ${downloads.join(' ')}`);
  console.log(
    JSON.stringify({
      status: 'ok',
      platform: process.platform,
      arch: process.arch,
      programMB: Math.round(program.length / 1e6),
      downloads,
    })
  );
} finally {
  server.stop(true);
  await rm(scratch, { recursive: true, force: true });
}
