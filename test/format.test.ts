import { describe, expect, test } from 'bun:test';
import {
  errorRate,
  formatBytes,
  formatDuration,
  formatShortId,
  formatMs,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUptime,
  jobDuration,
  stripAnsi,
} from '../src/lib/format';

describe('formatNumber', () => {
  test('groups thousands with a dot', () => {
    expect(formatNumber(14608)).toBe('14.608');
    expect(formatNumber(73181)).toBe('73.181');
  });
  test('nullish → "0"', () => {
    expect(formatNumber(undefined)).toBe('0');
    expect(formatNumber(null)).toBe('0');
    expect(formatNumber(Number.NaN)).toBe('0');
  });
});

describe('formatPercent', () => {
  test('fraction → percent', () => {
    expect(formatPercent(0.0123)).toBe('1.23%');
    expect(formatPercent(0.0006)).toBe('0.06%');
  });
  test('nullish → "0%"', () => {
    expect(formatPercent(undefined)).toBe('0%');
  });
});

describe('errorRate', () => {
  test('computes failed / total', () => {
    expect(errorRate(90, 10)).toBeCloseTo(0.1);
  });
  test('zero total → null (no data is not “0% errors”)', () => {
    expect(errorRate(0, 0)).toBeNull();
  });
});

describe('formatDuration', () => {
  test('sub-second in ms', () => {
    expect(formatDuration(820)).toBe('820ms');
  });
  test('seconds', () => {
    expect(formatDuration(1400)).toBe('1.4s');
  });
  test('minutes', () => {
    expect(formatDuration(123000)).toBe('2m 3s');
  });
  test('rounding never yields "60.0s" or "Nm 60s"', () => {
    // 59.95–59.999s would render "60.0s" via toFixed(1) — must tip into minutes.
    expect(formatDuration(59949)).toBe('59.9s');
    expect(formatDuration(59950)).toBe('1m 0s');
    // 119.5–119.999s: independent rounding of the remainder gave "1m 60s".
    expect(formatDuration(119700)).toBe('2m 0s');
    expect(formatDuration(119400)).toBe('1m 59s');
  });
  test('a sub-1000 value that rounds up promotes to seconds (no "1000ms")', () => {
    expect(formatDuration(999.6)).toBe('1.0s');
    expect(formatDuration(999.4)).toBe('999ms');
    expect(formatDuration(1000)).toBe('1.0s');
  });
  test('unknown → "—"', () => {
    expect(formatDuration(undefined)).toBe('—');
    expect(formatDuration(-5)).toBe('—');
  });
});

describe('formatMs', () => {
  test('sub-second keeps a unit; ≥1s switches to seconds', () => {
    expect(formatMs(5)).toBe('5.0ms');
    expect(formatMs(42)).toBe('42ms');
    expect(formatMs(1500)).toBe('1.50s');
  });
  test('a value that rounds to "1000ms" promotes to seconds', () => {
    expect(formatMs(999.6)).toBe('1.00s');
    expect(formatMs(999.4)).toBe('999ms');
  });
  test('nullish → "—"', () => {
    expect(formatMs(undefined)).toBe('—');
    expect(formatMs(Number.NaN)).toBe('—');
  });
});

describe('formatRelativeTime', () => {
  test('seconds / minutes / hours', () => {
    const now = 1_000_000_000;
    expect(formatRelativeTime(now - 5_000, now)).toBe('5s ago');
    expect(formatRelativeTime(now - 120_000, now)).toBe('2m ago');
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe('3h ago');
  });
  test('nullish → "—"', () => {
    expect(formatRelativeTime(undefined)).toBe('—');
  });
});

describe('jobDuration', () => {
  test('computes when both timestamps present', () => {
    expect(jobDuration(1000, 1820)).toBe(820);
  });
  test('undefined when missing or negative', () => {
    expect(jobDuration(undefined, 1820)).toBeUndefined();
    expect(jobDuration(2000, 1000)).toBeUndefined();
  });
});

describe('formatBytes / formatUptime', () => {
  test('bytes', () => {
    expect(formatBytes(165 * 1024 * 1024)).toBe('165.0 MB');
    expect(formatBytes(512)).toBe('512 B');
  });
  test('uptime', () => {
    expect(formatUptime(3 * 86400 + 4 * 3600 + 12 * 60)).toBe('3d 4h 12m');
    expect(formatUptime(undefined)).toBe('—');
  });
});

describe('stripAnsi', () => {
  test('strips CSI color codes', () => {
    expect(stripAnsi('\u001b[1mbold\u001b[0m plain \u001b[2mdim\u001b[0m')).toBe('bold plain dim');
  });
  test('leaves legitimate bracketed text alone', () => {
    expect(stripAnsi('[Stats] Queue statistics')).toBe('[Stats] Queue statistics');
  });
  test('strips single-character escapes', () => {
    expect(stripAnsi('a\u001bMb\u001b\\c')).toBe('abc');
  });
});

describe('formatShortId', () => {
  test('keeps custom ids intact, however long', () => {
    expect(formatShortId('job-42')).toBe('job-42');
    expect(formatShortId('fresh-generation-1')).toBe('fresh-generation-1');
  });
  test('distinguishes UUIDv7 ids that share a time prefix', () => {
    const a = formatShortId('01a247a3-3e55-7762-ab57-7a2767fbffa9');
    const b = formatShortId('01a247a3-3e5b-71c8-a6ac-a0d176b98dd0');
    expect(a).toBe('01a2…fbffa9');
    expect(a).not.toBe(b);
  });
});
