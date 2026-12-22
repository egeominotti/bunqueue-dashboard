import { createHash } from 'node:crypto';
import {
  closeSync,
  fstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ROOT = join(import.meta.dir, '..');
export const INSTALL_SH = join(ROOT, 'install.sh');

const servers: Array<ReturnType<typeof Bun.serve>> = [];
const tempDirs: string[] = [];

export function cleanUpInstallers(): void {
  for (const server of servers.splice(0)) server.stop(true);
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function sha256(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

export function currentPlatformSuffix(): string {
  const os = process.platform === 'darwin' ? 'darwin' : 'linux';
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  return `${os}-${arch}`;
}

export function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

/** The program as releases pack it for macOS and Linux. */
export function tarXz(program: string): Uint8Array {
  const dir = makeTempDir('bq-install-pack-');
  writeFileSync(join(dir, 'bunqueue-dashboard'), program);
  const packed = Bun.spawnSync(['tar', '-cJf', 'packed.tar.xz', 'bunqueue-dashboard'], {
    cwd: dir,
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  });
  if (!packed.success) throw new Error(packed.stderr.toString());
  return readFileSync(join(dir, 'packed.tar.xz'));
}

/** A PATH with what a minimal Linux image has: no xz, and a tar that cannot read it. */
export function pathWithoutXz(): string {
  const dir = makeTempDir('bq-install-path-');
  const tools =
    'awk basename cat chmod cp curl cut dirname grep gzip head id ls mkdir mktemp mv openssl perl rm sed sha256sum shasum sort tail tr uname wc';
  for (const tool of tools.split(' ')) {
    const path = Bun.which(tool);
    if (path) symlinkSync(path, join(dir, tool));
  }
  writeFileSync(join(dir, 'tar'), '#!/bin/sh\n[ "$1" = --version ] && echo "tar 1.0"\nexit 2\n', {
    mode: 0o755,
  });
  return dir;
}

export async function runInstaller(args: string[], env: Record<string, string>, cwd = ROOT) {
  const proc = Bun.spawn(['/bin/sh', INSTALL_SH, ...args], {
    cwd,
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      HOME: env.HOME ?? makeTempDir('bq-install-home-'),
      SHELL: '/bin/zsh',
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

export function startMockReleaseServer(options: {
  latestLocation?: string;
  v190Payload: string;
  v191Payload: string;
  v190Checksums?: string;
  v191Checksums?: string;
  /** Also publish 1.9.0 compressed, as every release since 1.7.0 does: extension to bytes. */
  packed190?: Record<string, Uint8Array>;
  requests?: string[];
}) {
  const suffix = currentPlatformSuffix();
  const asset190 = `bunqueue-dashboard-v1.9.0-${suffix}`;
  const asset191 = `bunqueue-dashboard-v1.9.1-${suffix}`;
  const packed = Object.entries(options.packed190 ?? {});
  const packedSums = packed.map(([ext, data]) => `${sha256(data)}  ${asset190}${ext}\n`).join('');
  const sums190 =
    options.v190Checksums ?? `${sha256(options.v190Payload)}  ${asset190}\n${packedSums}`;
  const sums191 = options.v191Checksums ?? `${sha256(options.v191Payload)}  ${asset191}\n`;

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(req) {
      const { pathname } = new URL(req.url);
      options.requests?.push(pathname.split('/').at(-1)!);
      for (const [ext, data] of packed) {
        if (pathname.endsWith(`/v1.9.0/${asset190}${ext}`)) return new Response(data);
      }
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

export function readInstalledBinary(path: string): { content: string; mode: number } {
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
