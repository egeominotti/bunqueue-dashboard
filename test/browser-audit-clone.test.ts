import { describe, expect, test } from 'bun:test';
import type { JobFull } from '../src/lib/bqTypes';
import { buildCloneState } from '../src/lib/cloneJob';
import { initialAddJobValues } from '../src/pages/control/addJob/formModel';

const job = (over: Partial<JobFull>): JobFull =>
  ({ id: 'source', queue: 'orders', name: 'send', data: {}, ...over }) as JobFull;

describe('clone into Add Job', () => {
  test('keeps LIFO ordering and durable writes of the source job', () => {
    const clone = buildCloneState(job({ lifo: true, durable: true })).clone;
    expect(clone.options).toMatchObject({ lifo: true, durable: true });
    const values = initialAddJobValues(clone);
    expect([values.lifo, values.durable]).toEqual([true, true]);
  });

  test('a FIFO, non-durable source leaves both switches off', () => {
    const clone = buildCloneState(job({ lifo: false, durable: false })).clone;
    expect('lifo' in clone.options || 'durable' in clone.options).toBe(false);
    const values = initialAddJobValues(clone);
    expect([values.lifo, values.durable]).toEqual([false, false]);
  });

  test('a strategy stored without its own delay keeps its type on the numeric base', () => {
    const clone = buildCloneState(
      job({ backoff: 1000, backoffConfig: { type: 'exponential' } as JobFull['backoffConfig'] })
    ).clone;
    expect(clone.options.backoffConfig).toEqual({ type: 'exponential', delay: 1000 });
    const values = initialAddJobValues(clone);
    expect([values.backoffType, values.backoff]).toEqual(['exponential', '1000']);
  });
});
