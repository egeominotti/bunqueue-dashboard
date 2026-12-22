import { expect, test } from 'bun:test';
import { NAV } from '../src/components/layout/navigation';
import { titleFor } from '../src/components/layout/pageTitle';

test('makes discovery routes reachable in navigation with their own document titles', () => {
  const paths = NAV.flatMap((entry) => [entry, ...(entry.pages ?? [])].map((item) => item.to));
  expect(paths).toContain('/search');
  expect(paths).toContain('/failures');
  expect(paths).toContain('/metrics/history');
  expect(paths).toContain('/monitoring');
  expect(titleFor('/search')).toBe('Global search');
  expect(titleFor('/failures')).toBe('Failure diagnostics');
  expect(titleFor('/metrics/history')).toBe('Native metric history');
  expect(titleFor('/monitoring')).toBe('Monitoring setup');
});
