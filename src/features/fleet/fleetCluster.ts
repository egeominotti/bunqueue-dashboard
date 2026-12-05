import type { PostgresClusterBrokerNode, PostgresClusterStatus } from '@/lib/types';
import type { FleetNodeSnapshot } from './fleetClient';

export interface FleetNodeTelemetry {
  draining: boolean;
  ready: boolean | null;
  storageError: string | null;
  pushPerSec: number | null;
  pullPerSec: number | null;
  completePerSec: number | null;
  failPerSec: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  rssMb: number | null;
  uptimeMs: number | null;
  workersActive: number | null;
  workersTotal: number | null;
  cluster: PostgresClusterStatus | null;
}

export interface ClusterNodeRow {
  key: string;
  brokerId: string;
  label: string;
  source: 'direct' | 'peer';
  namespace: string | null;
  status: 'online' | 'draining' | 'degraded' | 'stale' | 'offline';
  activeLeases: number | null;
  workers: number | null;
  pushPerSec: number | null;
  p99Ms: number | null;
  rssMb: number | null;
  uptimeMs: number | null;
  heartbeatAgeMs: number | null;
  isSelf: boolean;
  profileId: string | null;
}

export interface AggregateFleetMetrics {
  totalBrokers: number;
  onlineBrokers: number;
  drainingBrokers: number;
  staleBrokers: number;
  totalPushPerSec: number | null;
  totalPullPerSec: number | null;
  totalCompletePerSec: number | null;
  totalFailPerSec: number | null;
  worstP95Ms: number | null;
  worstP99Ms: number | null;
  totalRssMb: number | null;
  namespaces: string[];
}

export interface FleetGcSummary {
  succeeded: number;
  failed: Array<{ name: string; error: string }>;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const addNum = (acc: number | null, v: number | null): number | null =>
  v === null ? acc : (acc ?? 0) + v;
const maxNum = (acc: number | null, v: number | null): number | null =>
  v !== null && (acc === null || v > acc) ? v : acc;

function parseClusterNode(value: unknown): PostgresClusterBrokerNode | null {
  if (!isRecord(value) || typeof value.brokerId !== 'string' || !value.brokerId) return null;
  const status = value.status === 'stale' ? 'stale' : value.status === 'online' ? 'online' : null;
  if (!status) return null;
  return {
    brokerId: value.brokerId,
    startedAt: num(value.startedAt) ?? 0,
    heartbeatAt: num(value.heartbeatAt) ?? 0,
    uptimeMs: num(value.uptimeMs) ?? 0,
    heartbeatAgeMs: num(value.heartbeatAgeMs) ?? 0,
    status,
    activeLeases: num(value.activeLeases) ?? 0,
    workers: num(value.workers) ?? 0,
    isSelf: value.isSelf === true,
  };
}

export function parseClusterStatus(value: unknown): PostgresClusterStatus | null {
  if (!isRecord(value) || value.mode !== 'postgres' || typeof value.brokerId !== 'string') {
    return null;
  }
  const nodes = Array.isArray(value.nodes)
    ? value.nodes.map(parseClusterNode).filter((n): n is PostgresClusterBrokerNode => n !== null)
    : [];
  return {
    mode: 'postgres',
    namespace: typeof value.namespace === 'string' && value.namespace ? value.namespace : 'default',
    brokerId: value.brokerId,
    staleThresholdMs: num(value.staleThresholdMs) ?? 30_000,
    nodes,
  };
}

function worstPercentile(percentiles: unknown, band: 'p95' | 'p99'): number | null {
  if (!isRecord(percentiles)) return null;
  let worst: number | null = null;
  for (const op of ['push', 'pull', 'ack']) {
    const entry = percentiles[op];
    if (!isRecord(entry)) continue;
    const candidate = num(entry[band]);
    if (candidate !== null && (worst === null || candidate > worst)) worst = candidate;
  }
  return worst;
}

export function parseDashboardTelemetry(
  dashboard: Record<string, unknown> | null,
  ready: Record<string, unknown> | null
): FleetNodeTelemetry | undefined {
  const hasDashboard =
    dashboard !== null && isRecord(dashboard.stats) && isRecord(dashboard.throughput);
  const hasReady = ready !== null && typeof ready.ready === 'boolean';
  if (!hasDashboard && !hasReady) return undefined;
  const stats = hasDashboard && isRecord(dashboard.stats) ? dashboard.stats : null;
  const tp = hasDashboard && isRecord(dashboard.throughput) ? dashboard.throughput : null;
  const mem = hasDashboard && isRecord(dashboard.memory) ? dashboard.memory : null;
  const lat = hasDashboard && isRecord(dashboard.latency) ? dashboard.latency : null;
  const wk = hasDashboard && isRecord(dashboard.workers) ? dashboard.workers : null;
  const st = hasReady && isRecord(ready.storage) ? ready.storage : null;
  return {
    draining: hasReady && ready.draining === true,
    ready: hasReady ? (ready.ready as boolean) : null,
    storageError: typeof st?.error === 'string' && st.error ? st.error : null,
    pushPerSec: num(tp?.pushPerSec),
    pullPerSec: num(tp?.pullPerSec),
    completePerSec: num(tp?.completePerSec),
    failPerSec: num(tp?.failPerSec),
    p95Ms: worstPercentile(lat?.percentiles, 'p95'),
    p99Ms: worstPercentile(lat?.percentiles, 'p99'),
    rssMb: num(mem?.rss),
    uptimeMs: num(stats?.uptime),
    workersActive: num(wk?.active),
    workersTotal: num(wk?.total),
    cluster: hasDashboard ? parseClusterStatus(dashboard.cluster) : null,
  };
}

function directNodeStatus(snapshot: FleetNodeSnapshot): ClusterNodeRow['status'] {
  if (!snapshot.server.reachable) return 'offline';
  if (snapshot.telemetry?.draining) return 'draining';
  if (!snapshot.server.healthy || snapshot.telemetry?.ready === false) return 'degraded';
  return 'online';
}

export function buildClusterInventory(snapshots: readonly FleetNodeSnapshot[]): ClusterNodeRow[] {
  const byBroker = new Map<string, ClusterNodeRow>();
  const rows: ClusterNodeRow[] = [];

  for (const snap of snapshots) {
    const cluster = snap.telemetry?.cluster ?? null;
    const brokerId = cluster?.brokerId ?? null;
    const selfPeer = cluster?.nodes.find((n) => n.isSelf || n.brokerId === brokerId);
    const row: ClusterNodeRow = {
      key: brokerId ? `broker:${brokerId}` : `profile:${snap.target.id}`,
      brokerId: brokerId ?? snap.target.id,
      label: snap.target.name,
      source: 'direct',
      namespace: cluster?.namespace ?? snap.agent.status?.postgresNamespace ?? null,
      status: directNodeStatus(snap),
      activeLeases: selfPeer?.activeLeases ?? null,
      workers: selfPeer?.workers ?? snap.telemetry?.workersActive ?? null,
      pushPerSec: snap.telemetry?.pushPerSec ?? null,
      p99Ms: snap.telemetry?.p99Ms ?? null,
      rssMb: snap.telemetry?.rssMb ?? null,
      uptimeMs: selfPeer?.uptimeMs ?? snap.telemetry?.uptimeMs ?? null,
      heartbeatAgeMs: selfPeer?.heartbeatAgeMs ?? null,
      isSelf: true,
      profileId: snap.target.id,
    };
    if (!brokerId) rows.push(row);
    else if (!byBroker.has(brokerId)) {
      byBroker.set(brokerId, row);
      rows.push(row);
    }
  }
  for (const snap of snapshots) {
    const cluster = snap.telemetry?.cluster;
    if (!cluster) continue;
    for (const peer of cluster.nodes) {
      const existing = byBroker.get(peer.brokerId);
      if (existing) {
        existing.activeLeases ??= peer.activeLeases;
        existing.heartbeatAgeMs ??= peer.heartbeatAgeMs;
        existing.workers ??= peer.workers;
        continue;
      }
      const peerRow: ClusterNodeRow = {
        key: `broker:${peer.brokerId}`,
        brokerId: peer.brokerId,
        label: peer.brokerId,
        source: 'peer',
        namespace: cluster.namespace,
        status: peer.status === 'stale' ? 'stale' : 'online',
        activeLeases: peer.activeLeases,
        workers: peer.workers,
        pushPerSec: null,
        p99Ms: null,
        rssMb: null,
        uptimeMs: peer.uptimeMs,
        heartbeatAgeMs: peer.heartbeatAgeMs,
        isSelf: false,
        profileId: null,
      };
      byBroker.set(peer.brokerId, peerRow);
      rows.push(peerRow);
    }
  }
  return rows;
}

export function computeAggregateFleetMetrics(
  snapshots: readonly FleetNodeSnapshot[],
  rows: readonly ClusterNodeRow[]
): AggregateFleetMetrics {
  const seenBrokers = new Set<string>();
  const namespaces = new Set<string>();
  const acc: Record<'push' | 'pull' | 'comp' | 'fail' | 'rss' | 'p95' | 'p99', number | null> = {
    push: null,
    pull: null,
    comp: null,
    fail: null,
    rss: null,
    p95: null,
    p99: null,
  };
  for (const snap of snapshots) {
    const t = snap.telemetry;
    const ns = t?.cluster?.namespace ?? snap.agent.status?.postgresNamespace;
    if (ns) namespaces.add(ns);
    if (!snap.server.reachable || !t) continue;
    const key = t.cluster?.brokerId ?? `profile:${snap.target.id}`;
    if (seenBrokers.has(key)) continue;
    seenBrokers.add(key);
    acc.push = addNum(acc.push, t.pushPerSec);
    acc.pull = addNum(acc.pull, t.pullPerSec);
    acc.comp = addNum(acc.comp, t.completePerSec);
    acc.fail = addNum(acc.fail, t.failPerSec);
    acc.rss = addNum(acc.rss, t.rssMb);
    acc.p95 = maxNum(acc.p95, t.p95Ms);
    acc.p99 = maxNum(acc.p99, t.p99Ms);
  }
  return {
    totalBrokers: rows.length,
    onlineBrokers: rows.filter((r) => r.status === 'online').length,
    drainingBrokers: rows.filter((r) => r.status === 'draining').length,
    staleBrokers: rows.filter((r) => r.status === 'stale').length,
    totalPushPerSec: acc.push,
    totalPullPerSec: acc.pull,
    totalCompletePerSec: acc.comp,
    totalFailPerSec: acc.fail,
    worstP95Ms: acc.p95,
    worstP99Ms: acc.p99,
    totalRssMb: acc.rss,
    namespaces: [...namespaces],
  };
}
