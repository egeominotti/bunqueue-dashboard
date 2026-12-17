import {
  acceptedBulkIds,
  acceptedJobId,
  createdSummary,
  describe,
  expect,
  parseAddJobNumbers,
  parseRepeat,
  queueNameError,
  resolveBackoff,
  test,
} from './mutating-forms-fixes.helpers';

// Regression tests for the "mutating forms" audit package: submit what you
// validated, never report a silent drop as a success, and keep pagination /
// confirmation state honest.

describe('AddJob', () => {
  test('a backoff strategy without a base delay keeps the strategy with the server default delay', () => {
    // Never dropped to a flat retry, and never sent without a delay (2.9.10 lost such jobs).
    expect(resolveBackoff(undefined, 'exponential')).toEqual({
      ok: true,
      backoff: { type: 'exponential', delay: 1000 },
    });
    expect(resolveBackoff(undefined, 'fixed', 30_000, 0.2)).toEqual({
      ok: true,
      backoff: { type: 'fixed', delay: 1000, maxDelay: 30_000, jitter: 0.2 },
    });
  });

  test('a blank backoff with no strategy still means "server default"', () => {
    expect(resolveBackoff(undefined, '')).toEqual({ ok: true, backoff: undefined });
  });

  test('a delay + strategy becomes the structured backoff (with optional maxDelay)', () => {
    expect(resolveBackoff(1000, 'fixed')).toEqual({
      ok: true,
      backoff: { type: 'fixed', delay: 1000 },
    });
    expect(resolveBackoff(1000, 'exponential', 60_000)).toEqual({
      ok: true,
      backoff: { type: 'exponential', delay: 1000, maxDelay: 60_000 },
    });
    expect(resolveBackoff(1000, '', 60_000).ok).toBe(false);
    expect(resolveBackoff(1000, '')).toEqual({ ok: true, backoff: 1000 });
  });

  test('the PUSHB summary reports only facts and never infers persisted jobs from ids', () => {
    expect(createdSummary(50, 50)).toEqual({
      ok: true,
      msg: 'Accepted 50 job submissions; server returned 50 distinct job IDs (deduplication may reuse existing jobs)',
    });
    const short = createdSummary(497, 500);
    expect(short.ok).toBe(true);
    expect(short.msg).toContain('Accepted 500 job submissions');
    expect(short.msg).toContain('497 distinct job IDs');
    expect(short.msg).not.toContain('Created');
  });

  test('rejects malformed single and bulk success envelopes', () => {
    expect(acceptedJobId({ ok: true, id: 'job-1' })).toBe('job-1');
    expect(() => acceptedJobId({ ok: true })).toThrow('malformed success response');
    expect(acceptedBulkIds({ ok: true, ids: ['a', 'a'] }, 2)).toEqual(['a', 'a']);
    expect(() => acceptedBulkIds({ ok: true, ids: ['a'] }, 2)).toThrow(
      'malformed success response'
    );
  });

  test('repeat input accepts Bunqueue 2.9.23 pattern/every options and rejects invalid shapes', () => {
    expect(parseRepeat('')).toEqual({ ok: true, repeat: undefined });
    expect(parseRepeat('{"every":60000,"limit":3}')).toEqual({
      ok: true,
      repeat: { every: 60000, limit: 3 },
    });
    expect(
      parseRepeat(
        '{"pattern":"0 9 * * *","tz":"Europe/Rome","startDate":1780000000000,"endDate":1790000000000,"immediately":true,"offset":500,"jobId":"daily-eu"}'
      )
    ).toEqual({
      ok: true,
      repeat: {
        pattern: '0 9 * * *',
        tz: 'Europe/Rome',
        startDate: 1_780_000_000_000,
        endDate: 1_790_000_000_000,
        immediately: true,
        offset: 500,
        jobId: 'daily-eu',
      },
    });
    expect(parseRepeat('{"pattern":""}').ok).toBe(false);
    expect(parseRepeat('{"every":60000,"pattern":"0 9 * * *"}').ok).toBe(false);
    expect(parseRepeat('{"every":60000,"startDate":2000,"endDate":1000}').ok).toBe(false);
    expect(parseRepeat('{"every":60000,"unknown":true}').ok).toBe(false);
    expect(parseRepeat('[]').ok).toBe(false);
    expect(parseRepeat('{"every":0}').ok).toBe(false);
    expect(parseRepeat('{"every":1.5}').ok).toBe(false);
    expect(parseRepeat('{"every":31536000001}').ok).toBe(false);
    expect(parseRepeat('{"every":1000,"limit":0}').ok).toBe(false);
    expect(parseRepeat('{"every":1000,"limit":1.5}').ok).toBe(false);
    expect(parseRepeat('{}').ok).toBe(false);
  });

  test('numeric options match the exact PUSH bounds and reject unsafe coercions', () => {
    expect(
      parseAddJobNumbers({
        priority: '-1000000',
        delay: '31536000000',
        maxAttempts: '1000',
        backoff: '86400000',
        timeout: '0',
      })
    ).toEqual({
      ok: true,
      options: {
        priority: -1_000_000,
        delay: 31_536_000_000,
        maxAttempts: 1000,
        backoff: 86_400_000,
        timeout: 0,
      },
    });
    expect(
      parseAddJobNumbers({ priority: '1.5', delay: '', maxAttempts: '', backoff: '', timeout: '' })
        .ok
    ).toBe(false);
    expect(
      parseAddJobNumbers({ priority: '', delay: '-1', maxAttempts: '', backoff: '', timeout: '' })
        .ok
    ).toBe(false);
    expect(
      parseAddJobNumbers({ priority: '', delay: '', maxAttempts: '0', backoff: '', timeout: '' }).ok
    ).toBe(false);
    expect(
      parseAddJobNumbers({
        priority: '',
        delay: '',
        maxAttempts: '',
        backoff: '',
        timeout: '9007199254740992',
      }).ok
    ).toBe(false);
  });

  test('grouped jobs use the 2.9.3 intra-group priority and max-size bounds', () => {
    expect(
      parseAddJobNumbers(
        {
          priority: '2097151',
          delay: '',
          maxAttempts: '',
          backoff: '',
          timeout: '',
          groupMaxSize: '9007199254740991',
        },
        true
      )
    ).toEqual({
      ok: true,
      options: { priority: 2_097_151, groupMaxSize: Number.MAX_SAFE_INTEGER },
    });
    expect(
      parseAddJobNumbers(
        {
          priority: '-1',
          delay: '',
          maxAttempts: '',
          backoff: '',
          timeout: '',
        },
        true
      ).ok
    ).toBe(false);
  });

  test('queue names follow the v2.8.55 grammar', () => {
    expect(queueNameError('orders:eu-west.1_retry')).toBeNull();
    expect(queueNameError('')).toContain('Choose');
    expect(queueNameError('orders/eu')).toContain('only');
    expect(queueNameError('q'.repeat(257))).toContain('256');
    // The broker grammar admits dots, but these two exact names cannot be
    // managed over HTTP: WHATWG URL parsing removes the path segment.
    expect(queueNameError('.')).toContain('path traversal segment');
    expect(queueNameError('..')).toContain('path traversal segment');
    expect(queueNameError('orders..archive')).toBeNull();
  });
});
