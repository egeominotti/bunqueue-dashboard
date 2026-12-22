import { afterEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { chmod, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { releaseAsset, selfUpdate } from '../scripts/selfUpdate';
import { parseServeCli } from '../scripts/serveCli';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');
const ASSET = 'bunqueue-dashboard-v2.0.0-linux-x64';

/** An installed program plus a release server that offers v2.0.0. */
async function setup(
  files: Record<string, Uint8Array | string>,
  location = '/releases/tag/v2.0.0',
  slashes = ''
) {
  const directory = await mkdtemp(join(tmpdir(), 'bq-update-'));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  const execPath = join(directory, 'bunqueue-dashboard');
  await writeFile(execPath, 'old program');
  await chmod(execPath, 0o755);
  const requests: string[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      const name = new URL(request.url).pathname.split('/').at(-1)!;
      requests.push(name);
      if (name === 'latest') return new Response(null, { status: 302, headers: { location } });
      const body = files[name];
      return body === undefined ? new Response('missing', { status: 404 }) : new Response(body);
    },
  });
  cleanups.push(() => server.stop(true));
  const lines: string[] = [];
  const run = (current = '1.0.0', compiled = true) =>
    selfUpdate({
      current,
      compiled,
      execPath,
      platform: 'linux',
      arch: 'x64',
      releaseBase: `http://127.0.0.1:${server.port}/releases${slashes}`,
      print: (line) => lines.push(line),
    });
  return { directory, execPath, lines, requests, run };
}

describe('bunqueue-dashboard update', () => {
  test('is a command of its own', () => {
    expect(parseServeCli(['update'], {})).toEqual({ mode: 'update' });
    expect(parseServeCli(['update', 'now'], {})).toMatchObject({ mode: 'error' });
    expect(parseServeCli(['--help'], {})).toMatchObject({ mode: 'help' });
  });

  test('replaces the program with the verified compressed release', async () => {
    const program = 'new program '.repeat(200);
    const gz = gzipSync(program);
    const { directory, execPath, lines, requests, run } = await setup({
      SHA256SUMS: `${sha256(program)}  ${ASSET}\n${sha256(gz)} *${ASSET}.gz\r\n`,
      [`${ASSET}.gz`]: gz,
    });
    await run();
    expect(await readFile(execPath, 'utf8')).toBe(program);
    expect((await stat(execPath)).mode & 0o111).toBeGreaterThan(0);
    expect(await readdir(directory)).toEqual(['bunqueue-dashboard']);
    expect(requests).toEqual(['latest', 'SHA256SUMS', `${ASSET}.gz`]);
    expect(lines.join('\n')).toContain('Updated from 1.0.0 to 2.0.0');
  });

  test('a release address may end with slashes, however many', async () => {
    const { lines, run } = await setup({}, '/releases/tag/v1.0.0', '//');
    await run();
    expect(lines).toEqual(['bunqueue-dashboard 1.0.0 is up to date.']);

    const odd = await setup({}, '/none', `${'/'.repeat(200_000)}x`);
    const start = performance.now();
    await expect(odd.run()).rejects.toThrow();
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  test('uses the plain file of a release without a compressed one', async () => {
    const { execPath, run } = await setup({
      SHA256SUMS: `${sha256('plain')}  ${ASSET}\n`,
      [ASSET]: 'plain',
    });
    await run();
    expect(await readFile(execPath, 'utf8')).toBe('plain');
  });

  test.each(['2.0.0', '2.1.0', '10.0.0'])(
    'downloads nothing when %s is installed',
    async (current) => {
      const { lines, requests, run } = await setup({});
      await run(current);
      expect(requests).toEqual(['latest']);
      expect(lines.join('\n')).toContain('up to date');
    }
  );

  test('keeps the installed program when anything is wrong with the download', async () => {
    const cases: [Record<string, string>, string][] = [
      [{ SHA256SUMS: `${'0'.repeat(64)}  ${ASSET}\n`, [ASSET]: 'tampered' }, 'checksum'],
      [{ SHA256SUMS: `${sha256('x')}  other-file\n`, [ASSET]: 'x' }, 'SHA256SUMS'],
      [{ SHA256SUMS: `${sha256('x')}  ${ASSET}\n` }, '404'],
    ];
    for (const [files, message] of cases) {
      const { directory, execPath, run } = await setup(files);
      await expect(run()).rejects.toThrow(message);
      expect(await readFile(execPath, 'utf8')).toBe('old program');
      expect(await readdir(directory)).toEqual(['bunqueue-dashboard']);
    }
    const hostile = await setup({}, '/releases/tag/v2.0.0/../../evil');
    await expect(hostile.run()).rejects.toThrow('latest release');
  });

  test('an npm or source install is told the right command instead', async () => {
    const { execPath, lines, requests, run } = await setup({});
    await run('1.0.0', false);
    expect(lines.join('\n')).toContain('bunx bunqueue-dashboard@latest');
    expect(requests).toEqual([]);
    expect(await readFile(execPath, 'utf8')).toBe('old program');
  });

  test('names the published file of each platform and refuses plain HTTP', async () => {
    expect(releaseAsset('v2.0.0', 'win32', 'x64')).toBe(
      'bunqueue-dashboard-v2.0.0-windows-x64.exe'
    );
    expect(releaseAsset('v2.0.0', 'darwin', 'arm64')).toBe(
      'bunqueue-dashboard-v2.0.0-darwin-arm64'
    );
    expect(() => releaseAsset('v2.0.0', 'freebsd', 'x64')).toThrow('freebsd');
    await expect(
      selfUpdate({
        current: '1.0.0',
        compiled: true,
        execPath: '/nowhere',
        platform: 'linux',
        arch: 'x64',
        releaseBase: 'http://example.com/releases',
        print: () => {},
      })
    ).rejects.toThrow('https');
  });
});
