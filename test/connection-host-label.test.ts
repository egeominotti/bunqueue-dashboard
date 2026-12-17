import { describe, expect, test } from 'bun:test';
import { connectionHostLabel } from '../src/lib/connectionLabel';

describe('connectionHostLabel', () => {
  test('names the dashboard proxy for relative base URLs', () => {
    expect(connectionHostLabel('/api', '127.0.0.1:8480')).toBe('127.0.0.1:8480/api');
    expect(connectionHostLabel('/internal/queue/api', 'ops.example.com')).toBe(
      'ops.example.com/internal/queue/api'
    );
    expect(connectionHostLabel('/api', '')).toBe('/api');
  });

  test('strips the scheme from absolute broker URLs', () => {
    expect(connectionHostLabel('http://broker.internal:6790', 'ignored:1')).toBe(
      'broker.internal:6790'
    );
    expect(connectionHostLabel('https://queue.example.com/base', 'ignored:1')).toBe(
      'queue.example.com/base'
    );
  });
});
