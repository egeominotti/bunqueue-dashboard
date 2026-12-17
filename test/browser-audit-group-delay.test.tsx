import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { bqQueueOperationsRepository } from '../src/features/queue-operations/infrastructure/bqQueueOperationsRepository';
import { QueueGroupReadback } from '../src/features/queue-operations/ui/QueueGroupReadback';
import { ensureDom } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;

// The value bunqueue returned for a waiting grouped job after a delay change.
const FRACTIONAL_DELAY = 70_981.443_847_656_25;

function groupWith(delay: unknown, timestamp: unknown = 1_797_505_681_376) {
  return {
    ok: true,
    group: {
      status: 'paused',
      meta: { concurrency: 1 },
      jobs: 1,
      active: 0,
      totalGrouped: 11,
      paused: true,
      entries: [{ id: 'job-1', name: 'send', priority: 0, delay, timestamp }],
      priorityCounts: { '0': 1 },
      rateLimit: null,
      rateLimitTtl: -2,
      concurrency: 1,
    },
  };
}

function serve(body: unknown) {
  globalThis.fetch = (async () => Response.json(body)) as typeof fetch;
}

describe('group readback with broker-computed delays', () => {
  beforeEach(() => {
    useConnectionStore.setState({ baseUrl: 'http://server.test', token: '', agentToken: '' });
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '' });
  });

  test('a fractional delay is accepted and shown rounded', async () => {
    serve(groupWith(FRACTIONAL_DELAY, 1_797_505_681_376.5));
    const snapshot = await bqQueueOperationsRepository.group('emails', 'tenant-c', 2, 100, 0, 24);
    expect(snapshot.entries[0]?.delay).toBe(FRACTIONAL_DELAY);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() =>
      root.render(createElement(MemoryRouter, {}, createElement(QueueGroupReadback, { snapshot })))
    );
    expect(host.textContent).toContain('70.981 ms');
    expect(host.textContent).not.toContain('70981.44');
    act(() => root.unmount());
    host.remove();
  });

  test('a negative or non-finite delay is still rejected', async () => {
    for (const delay of [-1, Number.NaN, '5']) {
      serve(groupWith(delay));
      await expect(
        bqQueueOperationsRepository.group('emails', 'tenant-c', 2, 100, 0, 24)
      ).rejects.toThrow('Malformed Queue group response');
    }
  });
});
