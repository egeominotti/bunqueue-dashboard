import { describe, expect, test } from 'bun:test';
import {
  formatSeconds,
  formatUntil,
  leaseState,
  nodeProcessFacts,
  pageRange,
  relayFailureKind,
  subscriptionFilterOf,
} from '../src/features/relay/domain/relayView';
import { BqError } from '../src/lib/bq';

describe('Relay view model', () => {
  test('pages, leases and durations', () => {
    expect(pageRange(0)).toEqual({ start: 0, end: 24 });
    expect(pageRange(3)).toEqual({ start: 75, end: 99 });
    expect(pageRange(-2)).toEqual({ start: 0, end: 24 });
    expect(leaseState({ leaseUntil: 101 }, 100)).toBe('healthy');
    expect(leaseState({ leaseUntil: 100 }, 100)).toBe('expired');
    expect(formatSeconds(42)).toBe('42s');
    expect(formatSeconds(125)).toBe('2m 5s');
    expect(formatSeconds(7_380)).toBe('2h 3m');
    expect(formatSeconds(-1)).toBe('—');
    expect(formatUntil(16_000, 1_000)).toBe('in 15s');
    expect(formatUntil(1_000, 91_000)).toBe('1m 30s ago');
  });

  test('process facts and subscription filters', () => {
    expect(nodeProcessFacts({ info: { name: 'n', host: 'h', pid: 0, version: 'v1.2.3' } })).toEqual(
      ['host h', 'pid 0', 'v1.2.3']
    );
    expect(
      nodeProcessFacts({ info: { name: null, host: null, pid: null, version: null } })
    ).toEqual([]);
    expect(subscriptionFilterOf('all', 'x')).toBeUndefined();
    expect(subscriptionFilterOf('node', '  ')).toBeUndefined();
    expect(subscriptionFilterOf('node', ' node-1 ')).toEqual({ nodeId: 'node-1' });
    expect(subscriptionFilterOf('pattern', 'orders.>')).toEqual({ pattern: 'orders.>' });
  });

  test('classifies failures by what the operator can do next', () => {
    expect(relayFailureKind(new TypeError('Failed to fetch'))).toBe('agent-unreachable');
    expect(relayFailureKind(new BqError('Request timed out', 0))).toBe('agent-unreachable');
    expect(
      relayFailureKind(
        new BqError('Start the managed Bunqueue server before using the Relay inspector', 409)
      )
    ).toBe('server-stopped');
    expect(relayFailureKind(new BqError('Configuration changed since revision 3', 409))).toBe(
      'other'
    );
    expect(relayFailureKind(new BqError('Bunqueue refused RelayGetNodes: x', 502))).toBe('other');
  });
});
