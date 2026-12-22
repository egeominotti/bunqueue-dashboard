import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

// Vite's build manifest is for scripts/check-bundle.ts, and only the hosted demo
// links to the social card: neither is ever requested from a running dashboard.
const UNSERVED = new Set(['.vite', 'og.png']);
const TEXT = /\.(?:css|js|json|svg)$/;

/**
 * Copy the built web files to `output`, text compressed, and return URL path to file.
 *
 * Compressed for two reasons: browsers receive them as they are, and `bun build
 * --aot` would otherwise compile the browser's `.js` files to machine code, because
 * a Worker started from a computed path could name any script in the program.
 */
export function embedAssets(dist: string, output: string): Record<string, string> {
  rmSync(output, { recursive: true, force: true });
  const assets: Record<string, string> = {};
  const visit = (relative: string): void => {
    for (const entry of readdirSync(join(dist, relative), { withFileTypes: true })) {
      if (UNSERVED.has(entry.name)) continue;
      const path = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        visit(path);
        continue;
      }
      const target = join(output, TEXT.test(path) ? `${path}.gz` : path);
      mkdirSync(dirname(target), { recursive: true });
      if (TEXT.test(path)) {
        writeFileSync(target, gzipSync(readFileSync(join(dist, path)), { level: 9 }));
      } else {
        copyFileSync(join(dist, path), target);
      }
      assets[path] = target;
    }
  };
  visit('');
  return assets;
}
