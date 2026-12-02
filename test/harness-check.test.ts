import { describe, expect, test } from 'bun:test';
import { runHarnessChecks } from '../scripts/check-harness';

describe('AI agent repository harness', () => {
  test('passes all mechanical repository invariants with zero violations', () => {
    expect(runHarnessChecks()).toEqual([]);
  });
});
