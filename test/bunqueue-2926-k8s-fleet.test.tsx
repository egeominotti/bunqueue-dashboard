import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import {
  type FleetNodeSnapshot,
  postgresTopologyKey,
  probeFleetWithTelemetry,
  runFleetGc,
} from '../src/features/fleet/fleetClient';
import {
  buildClusterInventory,
  computeAggregateFleetMetrics,
  parseClusterStatus,
  parseDashboardTelemetry,
} from '../src/features/fleet/fleetCluster';
import { FleetClusterPanel } from '../src/features/fleet/FleetClusterPanel';
import { EndpointDiagnostics } from '../src/pages/control/diagnostics/DiagnosticsPanels';
import { projectOverviewSnapshot } from '../src/pages/control/overview/model';
import { OverviewPro } from '../src/pages/control/OverviewPro';
import { ensureDom, settle } from './domSetup';

const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(element));
  return host;
}

const sampleCluster = {
  mode: 'postgres' as const,
  namespace: 'production',
  brokerId: 'pod-a',
  staleThresholdMs: 30_000,
  nodes: [
    {
      brokerId: 'pod-a',
      startedAt: 1000,
      heartbeatAt: 9000,
      uptimeMs: 120_000,
      heartbeatAgeMs: 1200,
      status: 'online' as const,
      activeLeases: 10,
      workers: 3,
      isSelf: true,
    },
    {
      brokerId: 'pod-b',
      startedAt: 1000,
      heartbeatAt: 8500,
      uptimeMs: 90_000,
      heartbeatAgeMs: 1500,
      status: 'online' as const,
      activeLeases: 8,
      workers: 2,
      isSelf: false,
    },
    {
      brokerId: 'pod-c',
      startedAt: 1000,
      heartbeatAt: 2000,
      uptimeMs: 45_000,
      heartbeatAgeMs: 42_000,
      status: 'stale' as const,
      activeLeases: 0,
      workers: 0,
      isSelf: false,
    },
  ],
};

function dashboardPayload() {
  return {
    ok: true,
    stats: {
      waiting: 5,
      active: 2,
      delayed: 0,
      completed: 99,
      dlq: 0,
      totalPushed: 100,
      totalPulled: 100,
      totalCompleted: 99,
      totalFailed: 1,
      uptime: 120_000,
    },
    throughput: { pushPerSec: 120, pullPerSec: 118, completePerSec: 115, failPerSec: 1 },
    latency: {
      averages: {},
      percentiles: {
        push: { p50: 1, p95: 4.2, p99: 8.5 },
        pull: { p50: 1, p95: 5.1, p99: 11.2 },
      },
    },
    memory: { heapUsed: 32, heapTotal: 64, rss: 180 },
    collections: {},
    workers: { total: 5, active: 3, list: [], truncated: false },
    crons: { total: 1, list: [], truncated: false },
    storage: {},
    cluster: sampleCluster,
    timestamp: Date.now(),
  };
}

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({
    profiles: [
      {
        id: 'vip',
        name: 'K8s VIP',
        baseUrl: 'https://vip.k8s.local/api',
        agentBaseUrl: 'https://vip.k8s.local/agent',
      },
    ],
    activeProfileId: 'vip',
    baseUrl: 'https://vip.k8s.local/api',
    agentBaseUrl: 'https://vip.k8s.local/agent',
    token: 'k8s-token',
    agentToken: '',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    profiles: [
      {
        id: 'default',
        name: 'Local Bunqueue',
        baseUrl: '/api',
        agentBaseUrl: 'http://localhost:6800',
      },
    ],
    activeProfileId: 'default',
    baseUrl: '/api',
    agentBaseUrl: 'http://localhost:6800',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Bunqueue 2.9.26 Kubernetes Active-Active HA cluster & Fleet', () => {
  test('discovers PostgreSQL cluster peers from /dashboard, deduplicates brokers, and runs fleet GC', async () => {
    const gcHits: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/health')) return Response.json({ ok: true, version: '2.9.26' });
      if (url.endsWith('/ready')) {
        return Response.json({ ok: false, ready: false, draining: true }, { status: 503 });
      }
      if (url.endsWith('/dashboard')) return Response.json(dashboardPayload());
      if (url.endsWith('/gc') && init?.method === 'POST') {
        gcHits.push(url);
        return Response.json({ ok: true });
      }
      return Response.json({ error: 'no agent' }, { status: 503 });
    }) as typeof fetch;

    const snapshots = await probeFleetWithTelemetry(['vip']);
    expect(snapshots[0].telemetry?.draining).toBe(true);
    expect(postgresTopologyKey(snapshots[0])).toBe('postgres-cluster\u0000production');

    const rows = buildClusterInventory(snapshots);
    expect(rows.map((r) => [r.brokerId, r.source, r.status])).toEqual([
      ['pod-a', 'direct', 'draining'],
      ['pod-b', 'peer', 'online'],
      ['pod-c', 'peer', 'stale'],
    ]);
    const metrics = computeAggregateFleetMetrics(snapshots, rows);
    expect(metrics).toMatchObject({
      totalBrokers: 3,
      onlineBrokers: 1,
      drainingBrokers: 1,
      staleBrokers: 1,
      totalPushPerSec: 120,
      worstP99Ms: 11.2,
      totalRssMb: 180,
      namespaces: ['production'],
    });

    const gc = await runFleetGc(['vip']);
    expect(gc).toEqual({ succeeded: 1, failed: [] });
    expect(gcHits).toEqual(['https://vip.k8s.local/api/gc']);

    let clickedGc = 0;
    const host = mount(
      createElement(FleetClusterPanel, {
        metrics,
        rows,
        gcBusy: false,
        gcResult: gc,
        canGc: true,
        onGcAll: () => {
          clickedGc += 1;
        },
      })
    );
    expect(host.textContent).toContain('Active-Active HA Brokers');
    expect(host.textContent).toContain('DRAINING');
    expect(host.textContent).toContain('STALE');
    const gcBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Compact all')
    );
    act(() => gcBtn?.click());
    expect(clickedGc).toBe(1);
    expect(parseClusterStatus({ mode: 'sqlite' })).toBeNull();
    expect(parseDashboardTelemetry(null, null)).toBeUndefined();
    const offline: FleetNodeSnapshot = {
      target: { id: 'x', name: 'X', baseUrl: '/api', agentBaseUrl: '/agent' },
      server: { reachable: false, healthy: false },
      agent: { reachable: false, healthy: false },
    };
    expect(buildClusterInventory([offline])[0].status).toBe('offline');
  });

  test('renders CLUSTER badge in OverviewPro and Draining state in Diagnostics /ready probe', async () => {
    const projected = projectOverviewSnapshot(dashboardPayload(), []);
    expect(projected.overview.cluster).toMatchObject({ online: 2, stale: 1, total: 3 });

    globalThis.fetch = (async (input: RequestInfo | URL) =>
      String(input).endsWith('/dashboard')
        ? Response.json(dashboardPayload())
        : Response.json([])) as typeof fetch;

    const overviewHost = mount(createElement(MemoryRouter, null, createElement(OverviewPro)));
    await settle(15);
    expect(overviewHost.textContent).toContain('CLUSTER 2/3 (1 stale)');

    const diagHost = mount(
      createElement(EndpointDiagnostics, {
        snapshot: {
          healthz: 'OK',
          live: 'OK',
          ready: { ok: false, ready: false, draining: true },
          metrics: null,
          healthzError: null,
          liveError: null,
          readyError: null,
          metricsError: null,
        },
      })
    );
    expect(diagHost.textContent).toContain('Draining');
    expect(diagHost.textContent).toContain('Graceful shutdown in progress');
  });
});
