import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const files: string[] = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).files;

// npm always packs these, whatever `files` says.
const ALWAYS_PACKED = new Set(['package.json', 'README.md', 'LICENSE']);
const packaged = (path: string) =>
  ALWAYS_PACKED.has(path) || files.some((entry) => path === entry || path.startsWith(`${entry}/`));

function relativeImports(source: string): string[] {
  const specifiers = [...source.matchAll(/\bfrom\s+['"](\.{1,2}\/[^'"]+)['"]/g)].map(
    (match) => match[1] ?? ''
  );
  return specifiers.filter(Boolean);
}

function resolveTs(fromFile: string, specifier: string): string {
  const base = normalize(join(dirname(fromFile), specifier));
  const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')];
  const found = candidates.find((candidate) => existsSync(join(ROOT, candidate)));
  return relative(ROOT, join(ROOT, found ?? `${base}.ts`))
    .split('\\')
    .join('/');
}

describe('npm package contents', () => {
  test('every relative import of a packaged script is itself packaged', () => {
    const missing: string[] = [];
    const scripts = files.filter((entry) => entry.startsWith('scripts/') && entry.endsWith('.ts'));
    for (const script of scripts) {
      if (!existsSync(join(ROOT, script))) continue; // generated at build time (embedded.gen.ts)
      for (const specifier of relativeImports(readFileSync(join(ROOT, script), 'utf8'))) {
        const target = resolveTs(script, specifier);
        if (!packaged(target)) missing.push(`${script} -> ${target}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test('the server runtime ships its governance and proxy helpers', () => {
    for (const path of [
      'scripts/serveProxyBody.ts',
      'agent/governance/governance.ts',
      'shared/governancePolicy.ts',
    ]) {
      expect(packaged(path)).toBe(true);
    }
  });
});
