import { describe, expect, test } from 'bun:test';
import { logLevelTone, toJobLogLine } from '../src/pages/control/job/jobLogLine';

describe('toJobLogLine', () => {
  test('reads structured Bunqueue log entries', () => {
    expect(
      toJobLogLine({ timestamp: 1_700_000_000_000, level: 'info', message: 'charged card' })
    ).toEqual({
      time: 1_700_000_000_000,
      level: 'info',
      message: 'charged card',
    });
  });

  test('keeps plain strings and falls back to JSON for unknown shapes', () => {
    expect(toJobLogLine('hello')).toEqual({ time: null, level: null, message: 'hello' });
    expect(toJobLogLine({ foo: 1 }).message).toBe('{"foo":1}');
    expect(toJobLogLine({ message: 'x', timestamp: 'bad' }).time).toBeNull();
  });

  test('maps levels to semantic tones', () => {
    expect(logLevelTone('ERROR')).toBe('text-danger');
    expect(logLevelTone('warn')).toBe('text-warning');
    expect(logLevelTone('trace')).toBe('text-muted');
    expect(logLevelTone(null)).toBe('text-muted');
  });
});
