import { describe, expect, test } from 'bun:test';
import { describeUpstreamFailure } from '../scripts/serveUpstreamError';

function fetchError(code: string, message: string): Error {
  return Object.assign(new TypeError(message), { code });
}

describe('describeUpstreamFailure', () => {
  test('names the cause of the connection errors people actually hit', () => {
    const cases: Array<[Error, string]> = [
      [
        fetchError(
          'ECONNREFUSED',
          'ECONNREFUSED: Unable to connect. Is the computer able to access the url?'
        ),
        'connection refused',
      ],
      [
        fetchError(
          'ConnectionRefused',
          'Unable to connect. Is the computer able to access the url?'
        ),
        'connection refused',
      ],
      [fetchError('ENOTFOUND', 'getaddrinfo ENOTFOUND queue.internal'), 'host not found'],
      [fetchError('ECONNRESET', 'socket hang up'), 'connection reset'],
      [fetchError('ETIMEDOUT', 'connect ETIMEDOUT'), 'timed out'],
      [Object.assign(new Error('The operation timed out.'), { name: 'TimeoutError' }), 'timed out'],
      [
        fetchError('DEPTH_ZERO_SELF_SIGNED_CERT', 'self signed certificate'),
        'TLS certificate rejected (DEPTH_ZERO_SELF_SIGNED_CERT)',
      ],
    ];
    for (const [error, cause] of cases) {
      expect(describeUpstreamFailure('http://127.0.0.1:6790', error)).toBe(
        `bunqueue unreachable at http://127.0.0.1:6790 (${cause})`
      );
    }
  });

  test('keeps an unknown error readable and drops the runtime boilerplate', () => {
    expect(
      describeUpstreamFailure(
        'http://q:6790',
        new Error('Unable to connect. Is the computer able to access the url?')
      )
    ).toBe('bunqueue unreachable at http://q:6790 (Unable to connect)');
    expect(describeUpstreamFailure('http://q:6790', new Error('weird failure'))).toBe(
      'bunqueue unreachable at http://q:6790 (weird failure)'
    );
    expect(describeUpstreamFailure('http://q:6790', 'not an error')).toBe(
      'bunqueue unreachable at http://q:6790 (not an error)'
    );
  });

  test('stays fast and bounded on a hostile error message', () => {
    const hostile = new Error(`x${' '.repeat(200_000)}!`);
    const started = performance.now();
    const text = describeUpstreamFailure('http://q:6790', hostile);
    expect(performance.now() - started).toBeLessThan(50);
    expect(text.length).toBeLessThanOrEqual(
      'bunqueue unreachable at http://q:6790 ()'.length + 300
    );
  });
});
