import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureSqliteParentDir } from '../agent/manager/storageMode';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('ensureSqliteParentDir', () => {
  test('creates missing parent folders so a fresh install can open its database', () => {
    const root = mkdtempSync(join(tmpdir(), 'bq-sqlite-'));
    roots.push(root);
    const dataPath = join(root, 'nested', 'data', 'bunq.db');
    ensureSqliteParentDir(dataPath);
    expect(statSync(join(root, 'nested', 'data')).isDirectory()).toBe(true);
    expect(existsSync(dataPath)).toBe(false);
  });

  test('is idempotent and ignores in-memory or URI paths', () => {
    const root = mkdtempSync(join(tmpdir(), 'bq-sqlite-'));
    roots.push(root);
    const dataPath = join(root, 'bunq.db');
    ensureSqliteParentDir(dataPath);
    ensureSqliteParentDir(dataPath);
    expect(() => ensureSqliteParentDir(':memory:')).not.toThrow();
    expect(() => ensureSqliteParentDir('file:bunq.db?mode=memory')).not.toThrow();
    expect(() => ensureSqliteParentDir('')).not.toThrow();
  });
});
