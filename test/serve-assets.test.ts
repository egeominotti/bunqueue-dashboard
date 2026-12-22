import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { embedAssets } from '../scripts/embedAssets';
import { acceptsGzip, createAssetServer } from '../scripts/serveAssets';
import { createServeHandler } from '../scripts/serveHandler';

const SCRIPT = `export const text = "${'hello world '.repeat(200)}";`;
const STYLE = `.a{src:url(/assets/font-1.woff2)}${'.b{color:red}'.repeat(200)}`;
let root: string;
let assets: Record<string, string>;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'bq-assets-'));
  const dist = join(root, 'dist');
  await mkdir(join(dist, '.vite'), { recursive: true });
  await Bun.write(join(dist, 'index.html'), '<div id="root"></div>');
  await Bun.write(join(dist, 'og.png'), 'social card');
  await Bun.write(join(dist, '.vite/manifest.json'), '{}');
  await Bun.write(join(dist, 'assets/app-1.js'), SCRIPT);
  await Bun.write(join(dist, 'assets/app-1.css'), STYLE);
  await Bun.write(join(dist, 'assets/font-1.woff2'), 'font');
  await Bun.write(join(root, 'out/stale.js.gz'), 'from an earlier build');
  assets = embedAssets(dist, join(root, 'out'));
});
afterAll(() => rm(root, { recursive: true, force: true }));

const get = (path: string, encoding = 'gzip, deflate, br', basePath = '') =>
  createAssetServer(assets, basePath)(
    new Request(`http://localhost${path}`, { headers: { 'accept-encoding': encoding } }),
    path
  );

describe('embedded web files', () => {
  test('text is stored compressed, fonts as they are, and nothing unused is kept', async () => {
    expect(Object.keys(assets).sort()).toEqual([
      '/assets/app-1.css',
      '/assets/app-1.js',
      '/assets/font-1.woff2',
      '/index.html',
    ]);
    expect(assets['/assets/app-1.js']).toEndWith('app-1.js.gz');
    expect(Bun.file(assets['/assets/app-1.js']!).size).toBeLessThan(SCRIPT.length / 5);
    expect((await readdir(join(root, 'out'))).sort()).toEqual(['assets', 'index.html']);
  });

  test('browsers get the compressed bytes and may keep them', async () => {
    const response = (await get('/assets/app-1.js'))!;
    expect(response.headers.get('content-encoding')).toBe('gzip');
    expect(response.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(response.headers.get('vary')).toBe('accept-encoding');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    const body = await response.bytes();
    expect(body.length).toBeLessThan(SCRIPT.length / 5);
    expect(new TextDecoder().decode(Bun.gunzipSync(body))).toBe(SCRIPT);
  });

  test('a client without gzip gets the original text', async () => {
    for (const encoding of ['identity', '', 'br', 'gzip;q=0']) {
      const response = (await get('/assets/app-1.js', encoding))!;
      expect(response.headers.get('content-encoding')).toBeNull();
      expect(response.headers.get('vary')).toBe('accept-encoding');
      expect(await response.text()).toBe(SCRIPT);
    }
  });

  test('fonts are served untouched and unknown files are left to the caller', async () => {
    const font = (await get('/assets/font-1.woff2'))!;
    expect(font.headers.get('content-encoding')).toBeNull();
    expect(font.headers.get('content-type')).toBe('font/woff2');
    expect(await font.text()).toBe('font');
    expect(await get('/assets/missing.js')).toBeNull();
    expect(await get('/constructor')).toBeNull();
  });

  test('styles follow the base path, compressed or not', async () => {
    const compressed = (await get('/assets/app-1.css', 'gzip', '/queue'))!;
    expect(compressed.headers.get('content-encoding')).toBe('gzip');
    const css = new TextDecoder().decode(Bun.gunzipSync(await compressed.bytes()));
    expect(css).toStartWith('.a{src:url(/queue/assets/font-1.woff2)}');
    expect(await (await get('/assets/app-1.css', 'identity', '/queue'))!.text()).toBe(css);
    expect(await (await get('/assets/app-1.css', 'identity'))!.text()).toBe(STYLE);
  });

  test('the page is always checked again, and a missing file is never remembered', async () => {
    const handle = createServeHandler({
      api: 'http://127.0.0.1:1',
      indexHtml: '<div id="root"></div>',
      assets,
      agentHandle: async () => new Response('agent'),
      remoteAgentHandle: async () => new Response('agent'),
      allowedOrigins: ['http://localhost'],
      allowedHosts: ['localhost'],
      agentBridge: true,
      agentTokenConfigured: false,
    });
    const cache = async (path: string) => {
      const response = await handle(
        new Request(`http://localhost${path}`, { headers: { host: 'localhost' } })
      );
      return `${response.status} ${response.headers.get('cache-control')}`;
    };
    expect(await cache('/')).toBe('200 no-cache');
    expect(await cache('/jobs')).toBe('200 no-cache');
    expect(await cache('/assets/gone-1.js')).toBe('404 no-store');
    expect(await cache('/assets/app-1.js')).toBe('200 public, max-age=31536000, immutable');
  });

  test('reads Accept-Encoding the way browsers and proxies send it', () => {
    for (const yes of ['gzip', 'br, GZIP', 'gzip;q=0.5', 'deflate,gzip; q=1.0']) {
      expect(acceptsGzip(yes)).toBe(true);
    }
    for (const no of [null, '', 'br', 'gzip;q=0', 'gzip; q=0.000, br', 'x-gzipped']) {
      expect(acceptsGzip(no)).toBe(false);
    }
  });
});
