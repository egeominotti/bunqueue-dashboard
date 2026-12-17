import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { bq } from '../src/lib/bq';
import { concurrencyReceipt } from '../src/pages/control/queue/ConcurrencyPolicyCard';
import { LimitsCards } from '../src/pages/control/queue/LimitsCards';
import { concurrencyArgs } from '../src/pages/control/queue/queueActionModel';
import {
  button,
  byName,
  change,
  click,
  installStableFixHooks,
  render,
} from './control-pages-stable-fixes.helpers';

const realFetch = globalThis.fetch;

installStableFixHooks();

beforeEach(() => {
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('Bunqueue 2.10 queue concurrency TTL', () => {
  test('concurrencyArgs keeps permanent policies and validates expiring ones', () => {
    expect(concurrencyArgs('4')).toEqual({ value: 4, valid: true });
    expect(concurrencyArgs('4', '', true)).toEqual({ value: 4, valid: false });
    expect(concurrencyArgs('4', '1.5', true)).toEqual({ value: 4, ttlSeconds: 1.5, valid: true });
    expect(concurrencyArgs('4', '0', true).valid).toBe(false);
    expect(concurrencyArgs('4', '31536001', true).valid).toBe(false);
    expect(concurrencyArgs('0', '10', true).valid).toBe(false);
  });

  test('requires a TTL in Expires mode and sends ttlSeconds to PUT /concurrency', async () => {
    const runs: Array<{ label: string; confirm?: string; task: () => Promise<unknown> }> = [];
    const view = render(
      createElement(LimitsCards, {
        queue: 'orders',
        busy: false,
        run: (label: string, task: () => Promise<unknown>, confirm?: string) => {
          runs.push({ label, task, confirm });
        },
      })
    );
    change(byName(view.host, 'concurrency'), '3');
    change(byName(view.host, 'concurrency-ttl-mode'), 'expires');
    const replace = () =>
      [...view.host.querySelectorAll('button')].filter((entry) =>
        entry.textContent?.includes('Replace policy')
      )[1] as HTMLButtonElement;
    expect(replace().disabled).toBe(true);
    expect(view.host.textContent).toContain('the TTL a positive number of seconds');

    change(byName(view.host, 'concurrency-ttl'), '120');
    expect(replace().disabled).toBe(false);
    click(replace());
    expect(runs).toHaveLength(1);
    expect(runs[0].confirm).toBe(
      'Replace the current concurrency policy for "orders" with a limit of 3 in-flight jobs that expires after 120s?'
    );
    expect(concurrencyReceipt(3, 120, Date.UTC(2026, 0, 1))).toBe(
      'Applied a limit of 3 in-flight jobs that expires after 120s at 2026-01-01T00:00:00.000Z. It reverts at 2026-01-01T00:02:00.000Z.'
    );
    expect(concurrencyReceipt(1, undefined, Date.UTC(2026, 0, 1))).toBe(
      'Applied a permanent limit of 1 in-flight job at 2026-01-01T00:00:00.000Z.'
    );

    const bodies: unknown[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      bodies.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: await request.json(),
      });
      return Response.json({ ok: true });
    }) as typeof fetch;
    await runs[0].task();
    await bq.setConcurrency('orders', 2);
    expect(bodies).toEqual([
      {
        method: 'PUT',
        path: '/queues/orders/concurrency',
        body: { concurrency: 3, ttlSeconds: 120 },
      },
      { method: 'PUT', path: '/queues/orders/concurrency', body: { concurrency: 2 } },
    ]);
    expect(button(view.host, 'Ensure no concurrency limit').disabled).toBe(true);
  });
});
