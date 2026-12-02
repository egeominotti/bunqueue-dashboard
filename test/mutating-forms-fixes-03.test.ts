import {
  bulkSummary,
  describe,
  expect,
  test,
  validateBulkItems,
} from './mutating-forms-fixes.helpers';

describe('BulkAddJobs', () => {
  test('spec validation blocks silent option loss and invalid relationships', () => {
    expect(validateBulkItems([{ data: {}, unexpected: true }], {}, 'spec').ok).toBe(false);
    expect(validateBulkItems([{ data: {}, priority: 1.5 }], {}, 'spec').ok).toBe(false);
    expect(validateBulkItems([{ data: {}, repeat: { pattern: '' } }], {}, 'spec').ok).toBe(false);
    expect(
      validateBulkItems([{ data: {}, repeat: { every: 1000, extra: true } }], {}, 'spec').ok
    ).toBe(false);
    expect(
      validateBulkItems([{ data: {}, customId: 'conflict', repeat: { every: 1000 } }], {}, 'spec')
        .ok
    ).toBe(false);
    expect(
      validateBulkItems(
        [{ data: {}, dependsOn: ['p-1'], repeat: { pattern: '0 9 * * *' } }],
        {},
        'spec'
      ).ok
    ).toBe(false);
    expect(
      validateBulkItems(
        [{ data: {}, backoff: { type: 'exponential', delay: 1000, maxDelay: 86_400_001 } }],
        {},
        'spec'
      ).ok
    ).toBe(false);
    expect(
      validateBulkItems(
        [{ data: {}, backoff: { type: 'exponential', delay: 1000, maxDelay: -1 } }],
        {},
        'spec'
      ).ok
    ).toBe(false);
    expect(
      validateBulkItems(
        [{ data: {}, uniqueKey: 'u', dedup: { ttl: 1000, typo: true } }],
        {},
        'spec'
      ).ok
    ).toBe(false);
    for (const unsafe of [
      'parentId',
      'childrenIds',
      'failParentOnFailure',
      'removeDependencyOnFailure',
      'continueParentOnFailure',
      'ignoreDependencyOnFailure',
      'keepLogs',
      'sizeLimit',
      'debounceId',
      'debounceTtl',
    ]) {
      expect(validateBulkItems([{ data: {}, [unsafe]: true }], {}, 'spec').ok).toBe(false);
    }
    expect(validateBulkItems([{ data: {}, jobId: 'a', customId: 'b' }], {}, 'spec').ok).toBe(false);
    expect(
      validateBulkItems(
        [
          { data: {}, jobId: 'a', dependsOn: ['b'] },
          { data: {}, jobId: 'b', dependsOn: ['a'] },
        ],
        {},
        'spec'
      ).ok
    ).toBe(false);
    expect(
      validateBulkItems(
        [
          { data: {}, jobId: 'duplicate' },
          { data: {}, customId: 'duplicate' },
        ],
        {},
        'spec'
      ).ok
    ).toBe(false);
  });

  test('valid full specs survive validation as the exact request bodies', () => {
    const parsed = validateBulkItems(
      [
        {
          data: { order: 1 },
          priority: '5',
          customId: 99,
          uniqueKey: 'order-99',
          backoff: { type: 'exponential', delay: 500, maxDelay: 60_000 },
          dedup: { ttl: 5000, replace: true },
          dependsOn: ['external-parent'],
          stallTimeout: 30_000,
          stackTraceLimit: 25,
          timestamp: 123456789,
        },
        {
          data: { digest: true },
          repeat: {
            pattern: '0 9 * * *',
            limit: 10,
            tz: 'Europe/Rome',
            startDate: 1_780_000_000_000,
            endDate: 1_790_000_000_000,
            immediately: true,
            offset: 250,
            jobId: 'digest-eu',
          },
        },
      ],
      {},
      'spec'
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.bodies[0]).toMatchObject({
        data: { order: 1 },
        priority: 5,
        jobId: '99',
        uniqueKey: 'order-99',
        backoff: { type: 'exponential', delay: 500, maxDelay: 60_000 },
        dedup: { ttl: 5000, replace: true },
        dependsOn: ['external-parent'],
        stallTimeout: 30_000,
        stackTraceLimit: 25,
        timestamp: 123456789,
      });
      expect(parsed.bodies[1]).toMatchObject({
        data: { digest: true },
        repeat: {
          pattern: '0 9 * * *',
          limit: 10,
          tz: 'Europe/Rome',
          startDate: 1_780_000_000_000,
          endDate: 1_790_000_000_000,
          immediately: true,
          offset: 250,
          jobId: 'digest-eu',
        },
      });
    }
  });

  test('bulk import describes accepted submissions and distinct ids', () => {
    expect(bulkSummary(2, 2, 'orders')).toEqual({
      ok: true,
      msg: 'Accepted 2 job submissions in orders; server returned 2 distinct job IDs (deduplication may reuse existing jobs)',
    });
    const short = bulkSummary(497, 500, 'orders');
    expect(short.ok).toBe(true);
    expect(short.msg).toContain('Accepted 500 job submissions');
    expect(short.msg).toContain('497 distinct job IDs');
    expect(short.msg).not.toContain('Created');
  });
});
