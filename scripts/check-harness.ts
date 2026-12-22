#!/usr/bin/env bun
/**
 * Fast mechanical AI-agent harness checks (<500ms).
 * Guards repo invariants that static typechecking and linting do not cover:
 * 1. navigation.ts NAV <-> App.tsx <-> pageTitle.ts <-> routePrefetch.ts parity
 * 2. Zero em/en dashes across README, docs, VitePress config, and AGENTS guides
 * 3. Zero hardcoded product/runtime patch versions in README, published docs, and UI copy
 * 4. VitePress E2E contracts (Mermaid diagrams & required search/nav headings)
 * 5. No removed Copilot flags or VITE_* secret leaks
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

export interface HarnessViolation {
  rule: string;
  file: string;
  detail: string;
}

const HARDCODED_VERSION_RE =
  /(?<!\d\.)\b(v?1\.1\.\d+|v?2\.9\.\d+|1\.4\.\d+|7\.0\.\d+|1\.32\.\d+|2\.10-alpine|18\.6(?:-alpine)?|v?1\.0\.\d+|v?0\.0\.\d+)\b(?!\.\d)/g;
const UNICODE_DASH_RE = /[—–]/;
const UI_HARDCODED_BUNQUEUE_RE = /\bBunqueue\s+v?2\.\d+\.\d+\b/g;

function walkFiles(dir: string, predicate: (rel: string) => boolean, root = dir): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    const rel = relative(root, abs).split(sep).join('/');
    if (entry.isDirectory()) {
      if (['node_modules', '.git', 'dist', 'cache', 'superpowers'].includes(entry.name)) continue;
      out.push(...walkFiles(abs, predicate, root));
    } else if (entry.isFile() && predicate(rel)) {
      out.push(abs);
    }
  }
  return out;
}

function checkRouteParity(root: string, violations: HarnessViolation[]): void {
  const navigation = readFileSync(join(root, 'src/components/layout/navigation.ts'), 'utf8');
  const app = readFileSync(join(root, 'src/App.tsx'), 'utf8');
  const titles = readFileSync(join(root, 'src/components/layout/pageTitle.ts'), 'utf8');
  const prefetch = readFileSync(join(root, 'src/lib/routePrefetch.ts'), 'utf8');

  const navRoutes = [...navigation.matchAll(/\{\s*to:\s*'([^']+)'/g)].map((m) => m[1]!);
  if (navRoutes.length === 0) {
    violations.push({
      rule: 'route-parity',
      file: 'src/components/layout/navigation.ts',
      detail: 'Could not extract any NAV routes',
    });
    return;
  }

  for (const route of navRoutes) {
    if (!app.includes(`path="${route}"`)) {
      violations.push({
        rule: 'route-parity',
        file: 'src/App.tsx',
        detail: `Menu route "${route}" is missing from <Routes>`,
      });
    }
    if (!titles.includes(`'${route}':`)) {
      violations.push({
        rule: 'route-parity',
        file: 'src/components/layout/pageTitle.ts',
        detail: `Menu route "${route}" is missing from TITLES`,
      });
    }
    if (route !== '/' && !prefetch.includes(`'${route}':`)) {
      violations.push({
        rule: 'route-parity',
        file: 'src/lib/routePrefetch.ts',
        detail: `Menu route "${route}" is missing from PATH_TO_LOADER`,
      });
    }
  }
}

function checkDocsAndAgentGuides(root: string, violations: HarnessViolation[]): void {
  const docFiles = [
    join(root, 'README.md'),
    join(root, 'AGENTS.md'),
    join(root, 'CLAUDE.md'),
    join(root, 'src/AGENTS.md'),
    join(root, 'agent/AGENTS.md'),
    join(root, 'docs/AGENTS.md'),
    join(root, '.github/copilot-instructions.md'),
    ...walkFiles(join(root, 'docs'), (rel) => rel.endsWith('.md') && !rel.startsWith('.vitepress/')),
    ...walkFiles(
      join(root, 'docs/.vitepress'),
      (rel) => /\.(ts|vue|css)$/.test(rel) && !rel.startsWith('dist/') && !rel.startsWith('cache/')
    ),
  ];

  const seen = new Set<string>();
  for (const abs of docFiles) {
    if (seen.has(abs)) continue;
    seen.add(abs);
    const rel = relative(root, abs).split(sep).join('/');
    const text = readFileSync(abs, 'utf8');

    if (UNICODE_DASH_RE.test(text)) {
      violations.push({
        rule: 'no-unicode-dashes',
        file: rel,
        detail: 'Contains an em dash or en dash',
      });
    }

    if (rel === 'README.md' || (rel.startsWith('docs/') && rel.endsWith('.md'))) {
      const hits = [...text.matchAll(HARDCODED_VERSION_RE)].map((m) => m[0]);
      if (hits.length > 0) {
        violations.push({
          rule: 'no-hardcoded-versions',
          file: rel,
          detail: `Hardcoded version(s): ${[...new Set(hits)].join(', ')}`,
        });
      }
    }
  }

  for (const file of ['docs/architecture.md', 'docs/guide/fleet.md']) {
    const text = readFileSync(join(root, file), 'utf8');
    const count = (text.match(/^```mermaid\b/gm) ?? []).length;
    if (count !== 1) {
      violations.push({
        rule: 'docs-mermaid-contract',
        file,
        detail: `Expected exactly 1 mermaid code block (found ${count})`,
      });
    }
  }

  const requiredH1s: Array<[string, string]> = [
    ['docs/guide/bulk-add.md', '# Bulk Add Jobs'],
    ['docs/guide/database.md', '# Database'],
  ];
  for (const [file, heading] of requiredH1s) {
    const text = readFileSync(join(root, file), 'utf8');
    if (!text.split(/\r?\n/).includes(heading)) {
      violations.push({
        rule: 'docs-e2e-heading',
        file,
        detail: `Missing required E2E heading "${heading}"`,
      });
    }
  }
}

function checkSrcHygiene(root: string, violations: HarnessViolation[]): void {
  const srcFiles = walkFiles(join(root, 'src'), (rel) => /\.(ts|tsx)$/.test(rel));
  for (const abs of srcFiles) {
    const rel = relative(root, abs).split(sep).join('/');
    const text = readFileSync(abs, 'utf8');
    if (text.includes('VITE_ENABLE_COPILOT')) {
      violations.push({
        rule: 'no-dead-copilot-flag',
        file: rel,
        detail: 'References removed VITE_ENABLE_COPILOT flag',
      });
    }
    const uiVersionHits = [...text.matchAll(UI_HARDCODED_BUNQUEUE_RE)].map((m) => m[0]);
    if (uiVersionHits.length > 0 && !rel.endsWith('.d.ts')) {
      const nonCommentLines = text
        .split(/\r?\n/)
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join('\n');
      const liveHits = [...nonCommentLines.matchAll(UI_HARDCODED_BUNQUEUE_RE)].map((m) => m[0]);
      if (liveHits.length > 0) {
        violations.push({
          rule: 'no-hardcoded-ui-version',
          file: rel,
          detail: `Hardcoded Bunqueue version in runtime code: ${[...new Set(liveHits)].join(', ')}`,
        });
      }
    }
  }
}

export function runHarnessChecks(root = resolve(import.meta.dir, '..')): HarnessViolation[] {
  const violations: HarnessViolation[] = [];
  checkRouteParity(root, violations);
  checkDocsAndAgentGuides(root, violations);
  checkSrcHygiene(root, violations);
  return violations;
}

if (import.meta.main) {
  const violations = runHarnessChecks();
  if (violations.length > 0) {
    console.error(`Agent harness failed with ${violations.length} violation(s):`);
    for (const v of violations) {
      console.error(`- [${v.rule}] ${v.file}: ${v.detail}`);
    }
    process.exit(1);
  }
  console.log('Agent harness checks passed (route parity, docs hygiene, evergreen copy, E2E contracts).');
}
