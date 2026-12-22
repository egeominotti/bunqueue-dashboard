import { prefixCssAssetUrls } from './servePolicy';

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

export function acceptsGzip(header: string | null): boolean {
  return (header ?? '').split(',').some((part) => {
    const [name, ...parameters] = part.split(';').map((value) => value.trim().toLowerCase());
    return name === 'gzip' && !parameters.some((parameter) => /^q=0(?:\.0*)?$/.test(parameter));
  });
}

/** Serve the built web files, compressed ones as stored. Null when the path is not one of them. */
export function createAssetServer(assets: Record<string, string>, basePath: string) {
  const styles = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

  /** The stylesheet with its font addresses under the base path, compressed once. */
  const styleFor = (file: string): Promise<Uint8Array<ArrayBuffer>> => {
    let style = styles.get(file);
    if (!style) {
      style = readText(file).then((css) => Bun.gzipSync(prefixCssAssetUrls(css, basePath)));
      // A failed read must not be remembered.
      style.catch(() => styles.delete(file));
      styles.set(file, style);
    }
    return style;
  };

  return async (request: Request, path: string): Promise<Response | null> => {
    if (!Object.hasOwn(assets, path)) return null;
    const file = assets[path]!;
    const headers = new Headers();
    const type = CONTENT_TYPES[path.slice(path.lastIndexOf('.')).toLowerCase()];
    if (type) headers.set('content-type', type);
    // Vite puts a hash of the content in every name under /assets/.
    if (path.startsWith('/assets/')) {
      headers.set('cache-control', 'public, max-age=31536000, immutable');
    }

    const restyled = basePath !== '' && path.endsWith('.css');
    if (!restyled && !file.endsWith('.gz')) return new Response(Bun.file(file), { headers });
    headers.set('vary', 'accept-encoding');
    const stored = restyled ? await styleFor(file) : Bun.file(file);
    if (acceptsGzip(request.headers.get('accept-encoding'))) {
      headers.set('content-encoding', 'gzip');
      return new Response(stored, { headers });
    }
    const bytes = stored instanceof Uint8Array ? stored : await stored.bytes();
    return new Response(Bun.gunzipSync(bytes), { headers });
  };
}

async function readText(file: string): Promise<string> {
  const bytes = await Bun.file(file).bytes();
  return new TextDecoder().decode(file.endsWith('.gz') ? Bun.gunzipSync(bytes) : bytes);
}
