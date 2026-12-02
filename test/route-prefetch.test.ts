import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertEngine } from '../src/components/AlertEngine';
import { AlertEngineRunner } from '../src/components/AlertEngineRunner';
import { useAlertRuntimeStore } from '../src/components/dashboard/stores/alertRuntimeStore';
import { useAlertsStore } from '../src/components/dashboard/stores/alertsStore';
import { prefetchRoute, resetRoutePrefetchCache, ROUTE_LOADERS } from '../src/lib/routePrefetch';
import { ensureDom, settle } from './domSetup';

const realFetch = globalThis.fetch;

beforeEach(() => {
  ensureDom();
  resetRoutePrefetchCache();
  useAlertsStore.setState({ rules: [], channels: [] });
  useAlertRuntimeStore.setState({
    breaching: [],
    status: 'idle',
    error: null,
    connectionIdentity: null,
  });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  resetRoutePrefetchCache();
  useAlertsStore.setState({ rules: [], channels: [] });
  useAlertRuntimeStore.setState({
    breaching: [],
    status: 'idle',
    error: null,
    connectionIdentity: null,
  });
});

describe('routePrefetch and lazy AlertEngine gate', () => {
  test('prefetchRoute deduplicates known routes, ignores unknown paths, and respects saveData', () => {
    expect(prefetchRoute('/')).toBe(false);
    expect(prefetchRoute('/unknown-route')).toBe(false);
    expect(Object.keys(ROUTE_LOADERS).length).toBeGreaterThanOrEqual(40);

    const prevConnection = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true, effectiveType: '4g' },
    });
    expect(prefetchRoute('/queues')).toBe(false);

    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: false, effectiveType: '2g' },
    });
    expect(prefetchRoute('/queues')).toBe(false);

    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: prevConnection,
    });
    expect(prefetchRoute('/alerts')).toBe(true);
    expect(prefetchRoute('/alerts')).toBe(false);
  });

  test('AlertEngine stays idle with zero enabled rules and resets stale breaches', async () => {
    useAlertRuntimeStore.setState({
      breaching: [
        {
          ruleId: 'r1',
          ruleName: 'Old',
          metricLabel: 'Waiting',
          operator: '>',
          threshold: 5,
          value: 10,
          queue: '*',
          at: Date.now(),
        },
      ],
      status: 'live',
      error: null,
      connectionIdentity: 'id',
    });

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    try {
      act(() => root.render(createElement(AlertEngine)));
      await settle(10);
      expect(useAlertRuntimeStore.getState().breaching).toEqual([]);
      expect(useAlertRuntimeStore.getState().status).toBe('idle');

      // Enabling a rule lazily mounts AlertEngineRunner cleanly.
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ ok: true, stats: {} }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })) as typeof fetch;
      act(() => {
        useAlertsStore.setState({
          rules: [
            {
              id: 'r2',
              name: 'Backlog',
              metric: 'waiting',
              operator: '>',
              threshold: 100,
              queue: '*',
              enabled: true,
            },
          ],
        });
      });
      await settle(25);
      expect(useAlertRuntimeStore.getState().status).not.toBe('idle');
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  test('AlertEngineRunner mounts cleanly directly', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    try {
      act(() => root.render(createElement(AlertEngineRunner)));
      await settle(10);
      expect(useAlertRuntimeStore.getState().status).toBe('idle');
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
});
