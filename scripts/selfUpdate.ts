import { createHash } from 'node:crypto';
import { chmod, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isCompiledModule } from '../agent/compiledRuntime';
import pkg from '../package.json';

export const RELEASE_BASE = 'https://github.com/egeominotti/bunqueue-dashboard/releases';
const TAG = /\/releases\/tag\/(v\d+\.\d+\.\d+(?:[.-][0-9A-Za-z._-]+)?)(?:[?#].*)?$/;
const LOOPBACK = new Set(['127.0.0.1', 'localhost']);

export interface SelfUpdateOptions {
  current: string;
  /** False when Bun runs the package: a package manager owns those files. */
  compiled: boolean;
  execPath: string;
  platform: string;
  arch: string;
  releaseBase: string;
  print: (line: string) => void;
}

/** Name of the program published for a platform, as the installers build it. */
export function releaseAsset(tag: string, platform: string, arch: string): string {
  const os = { darwin: 'darwin', linux: 'linux', win32: 'windows' }[platform];
  if (!os || (arch !== 'x64' && arch !== 'arm64')) {
    throw new Error(`No published program for ${platform} ${arch}`);
  }
  // Windows on ARM runs the x64 program.
  return os === 'windows'
    ? `bunqueue-dashboard-${tag}-windows-x64.exe`
    : `bunqueue-dashboard-${tag}-${os}-${arch}`;
}

/** Replace the running program with the latest verified release, or leave it untouched. */
export async function selfUpdate(options: SelfUpdateOptions): Promise<void> {
  const { current, execPath, print } = options;
  if (!options.compiled) {
    print('This copy runs with Bun. Get the latest version with: bunx bunqueue-dashboard@latest');
    return;
  }
  const base = trustedBase(options.releaseBase);
  const tag = await latestTag(base);
  const version = tag.slice(1);
  if (Bun.semver.order(version, current) <= 0) {
    print(`bunqueue-dashboard ${current} is up to date.`);
    return;
  }
  const asset = releaseAsset(tag, options.platform, options.arch);
  const sums = new TextDecoder().decode(await download(`${base}/download/${tag}/SHA256SUMS`));
  const file = [`${asset}.gz`, asset].find((name) => publishedHash(sums, name));
  if (!file) throw new Error(`${asset} is not listed in SHA256SUMS`);

  print(`Downloading bunqueue-dashboard ${version}...`);
  const data = await download(`${base}/download/${tag}/${file}`);
  if (createHash('sha256').update(data).digest('hex') !== publishedHash(sums, file)) {
    throw new Error(`The checksum of ${file} does not match; nothing was changed`);
  }
  await replaceProgram(execPath, file.endsWith('.gz') ? gunzipSync(data) : data, options.platform);
  print(`Updated from ${current} to ${version}. Restart the dashboard to use it.`);
}

function trustedBase(value: string): string {
  const url = new URL(value);
  const local = url.protocol === 'http:' && LOOPBACK.has(url.hostname) && !url.username;
  if (url.protocol !== 'https:' && !local) throw new Error('The release address must use https');
  let end = value.length;
  while (value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
}

async function latestTag(base: string): Promise<string> {
  const response = await fetch(`${base}/latest`, {
    method: 'HEAD',
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
  });
  const tag = TAG.exec(response.headers.get('location') ?? '')?.[1];
  if (!tag) throw new Error('Could not find the latest release');
  return tag;
}

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok) throw new Error(`Download failed with HTTP ${response.status}: ${url}`);
  return response.bytes();
}

function publishedHash(sums: string, name: string): string | undefined {
  for (const line of sums.split('\n')) {
    const [hash, file] = line.trim().split(/\s+/);
    if (file?.replace(/^\*/, '') === name && /^[0-9a-f]{64}$/i.test(hash ?? '')) {
      return hash!.toLowerCase();
    }
  }
  return undefined;
}

/** Write next to the program, then rename: a failure never leaves half a file in its place. */
async function replaceProgram(target: string, data: Uint8Array, platform: string): Promise<void> {
  const staged = join(dirname(target), `.${basename(target)}.new.${process.pid}`);
  try {
    await writeFile(staged, data, { mode: 0o755 });
    await chmod(staged, 0o755);
    if (platform === 'win32') {
      // Windows locks a running program against replacement, but lets it be renamed.
      const previous = `${target}.old`;
      await rm(previous, { force: true });
      await rename(target, previous);
      try {
        await rename(staged, target);
      } catch (error) {
        await rename(previous, target);
        throw error;
      }
      return;
    }
    await rename(staged, target);
  } finally {
    await rm(staged, { force: true });
  }
}

/** `bunqueue-dashboard update`, for the copy that is running. */
export async function runSelfUpdate(): Promise<void> {
  try {
    await selfUpdate({
      current: pkg.version,
      compiled: isCompiledModule(import.meta.url),
      execPath: process.execPath,
      platform: process.platform,
      arch: process.arch,
      releaseBase: process.env.BUNQUEUE_DASHBOARD_RELEASE_BASE_URL?.trim() || RELEASE_BASE,
      print: (line) => console.log(line),
    });
  } catch (error) {
    console.error(`Error: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
