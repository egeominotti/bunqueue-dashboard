import { describe, expect, test } from 'bun:test';
import {
  assertRequiredBunVersion,
  assertSupportedBunVersion,
  isSupportedBunVersion,
  MIN_BUN_VERSION,
  REQUIRED_BUN_VERSION,
} from '../scripts/bunVersion';

describe('Bun runtime version policy', () => {
  test('accepts the exact repository CI pin', () => {
    expect(REQUIRED_BUN_VERSION).toBe('1.4.5');
    expect(Bun.version).toBe(REQUIRED_BUN_VERSION);
    expect(() => assertRequiredBunVersion()).not.toThrow();
  });

  test.each(['1.3.10', '1.4.0', '1.4.1', '1.4.4', '1.5.0', '2.0.0'])(
    'rejects unpinned Bun %s under exact pin check',
    (version) => {
      expect(() => assertRequiredBunVersion(version)).toThrow(
        `bunqueue-dashboard requires Bun ${REQUIRED_BUN_VERSION}; received ${version}`
      );
    }
  );

  test.each(['1.4.0', '1.4.5', '1.4.6', '1.10.0', '1.4.5+abc123', '2.0.0'])(
    'accepts supported runtime Bun %s (>= minimum floor)',
    (version) => {
      expect(MIN_BUN_VERSION).toBe('1.4.0');
      expect(isSupportedBunVersion(version)).toBe(true);
      expect(() => assertSupportedBunVersion(version)).not.toThrow();
    }
  );

  test.each(['1.3.10', '1.3.99', '0.9.0', '', 'invalid', '1.4', '1.4.0-canary.1'])(
    'rejects unsupported runtime Bun %s',
    (version) => {
      expect(isSupportedBunVersion(version)).toBe(false);
      expect(() => assertSupportedBunVersion(version)).toThrow(
        `bunqueue-dashboard requires Bun >= ${MIN_BUN_VERSION}; received ${version}`
      );
    }
  );
});
