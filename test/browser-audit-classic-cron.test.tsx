import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { Cron } from '../src/pages/Cron';
import { ensureDom, settle } from './domSetup';

ensureDom();
const realFetch = globalThis.fetch;
let saved: ReturnType<typeof useConnectionStore.getState>;
const unmounts: Array<() => void> = [];

beforeEach(() => {
  ensureDom();
  saved = useConnectionStore.getState();
  useConnectionStore.setState({ baseUrl: 'http://server-a.test', token: '', refreshMs: 60_000 });
});
afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  globalThis.fetch = realFetch;
  useConnectionStore.setState(saved, true);
});

describe('classic Cron next run', () => {
  test('a cron past its end date reads Ended, and an unknown next run is a dash', async () => {
    const crons = [
      { name: 'spring', queue: 'orders', schedule: '0 9 * * 1', nextRun: 0, endDate: 1_000 },
      { name: 'unknown', queue: 'orders', schedule: '0 2 * * *', nextRun: 0 },
    ];
    globalThis.fetch = (async () => Response.json({ ok: true, crons })) as typeof fetch;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(createElement(Cron)));
    unmounts.push(() => {
      act(() => root.unmount());
      host.remove();
    });
    await settle(5);
    const nextRun = (name: string) =>
      [...host.querySelectorAll('tbody tr')]
        .find((row) => row.textContent?.startsWith(name))
        ?.querySelectorAll('td')[3]?.textContent;
    expect(nextRun('spring')).toBe('Ended');
    expect(nextRun('unknown')).toBe('—');
    expect(host.textContent).not.toContain('1970');
  });
});
