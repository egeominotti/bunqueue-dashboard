import { describe, expect, jest, spyOn, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useAlertsStore } from '../src/components/dashboard/stores/alertsStore';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { alertConnectionIdentity, useAlertRuntimeStore } from '../src/lib/useAlertEngine';
import { Alerts } from '../src/pages/Alerts';
import { BreachSince } from '../src/pages/alerts/BreachSince';
import { ensureDom } from './domSetup';

describe('triggered alert "Since"', () => {
  test('keeps counting while the breach itself does not change', async () => {
    ensureDom();
    const start = 1_800_000_000_000;
    let clock = start;
    const now = spyOn(Date, 'now').mockImplementation(() => clock);
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      await act(async () => root.render(createElement(BreachSince, { at: start, intervalMs: 20 })));
      expect(host.textContent).toBe('0s ago');
      clock = start + 75_000;
      await act(async () => new Promise((resolve) => setTimeout(resolve, 60)));
      expect(host.textContent).toBe('1m ago');
      expect(host.querySelector('span')?.title).not.toBe('');
    } finally {
      await act(async () => root.unmount());
      now.mockRestore();
    }
  });

  test('the Alerts page advances "Since" with no new engine publish', async () => {
    ensureDom();
    const start = 1_800_000_000_000;
    let clock = start;
    const now = spyOn(Date, 'now').mockImplementation(() => clock);
    const { baseUrl, token } = useConnectionStore.getState();
    useAlertsStore.setState({
      rules: [
        {
          id: 'dlq',
          name: 'DLQ not empty',
          metric: 'dlq' as never,
          operator: '>' as const,
          threshold: 0,
          queue: '',
          channel: 'browser' as never,
          enabled: true,
        },
      ],
    });
    useAlertRuntimeStore.setState({
      status: 'live',
      error: null,
      connectionIdentity: alertConnectionIdentity(baseUrl, token),
      breaching: [
        {
          ruleId: 'dlq',
          ruleName: 'DLQ not empty',
          metricLabel: 'DLQ size',
          operator: '>',
          threshold: 0,
          value: 3,
          queue: '',
          at: start,
        },
      ],
    });
    const host = document.createElement('div');
    const root = createRoot(host);
    const since = () =>
      Array.from(host.querySelectorAll('tbody tr'))
        .find((row) => row.textContent?.includes('DLQ size'))
        ?.querySelector('td:last-child')?.textContent;
    jest.useFakeTimers();
    try {
      await act(async () => root.render(createElement(MemoryRouter, null, createElement(Alerts))));
      expect(since()).toBe('0s ago');
      clock = start + 125_000;
      act(() => jest.advanceTimersByTime(5_000));
      expect(since()).toBe('2m ago');
    } finally {
      await act(async () => root.unmount());
      jest.useRealTimers();
      now.mockRestore();
      useAlertRuntimeStore.setState({ breaching: [] });
    }
  });
});
