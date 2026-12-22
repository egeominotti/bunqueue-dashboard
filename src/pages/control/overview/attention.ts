import type { QueueSummaryFull } from '@/lib/bqTypes';
import { formatNumber } from '@/lib/format';
import type { OverviewResponse } from '@/lib/types';

export interface AttentionItem {
  text: string;
  /** The page where the operator can act on it. */
  to: string;
  critical?: boolean;
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

const ready = (queue: QueueSummaryFull) =>
  (queue.counts?.waiting ?? 0) + (queue.counts?.prioritized ?? 0);

const queuePage = (name: string) => `/queues/${encodeURIComponent(name)}`;

/** Queue names some connected worker listens to, or null when the server's list does not cover them all. */
function servedQueues(overview: OverviewResponse): Set<string> | null {
  const { workers, cluster } = overview;
  // Each broker of a cluster lists only the workers connected to itself.
  if (cluster || workers?.truncated || !Array.isArray(workers?.list)) return null;
  // A worker that stopped answering stays listed for a while: the active ones are
  // those the server heard from most recently.
  const active = [...workers.list]
    .sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0))
    .slice(0, workers.active);
  return new Set(active.flatMap((worker) => worker.queues ?? []));
}

/** What an operator should look at now, most serious first. Empty when all is well. */
export function findAttention(
  overview: OverviewResponse,
  queues: readonly QueueSummaryFull[]
): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (overview.storage?.diskFull === true) {
    items.push({
      text: 'The disk is full: new jobs cannot be saved',
      to: '/server',
      critical: true,
    });
  }

  const nodes = Array.isArray(overview.cluster?.nodes) ? overview.cluster.nodes : [];
  const stale = nodes.filter((node) => node.status === 'stale').length;
  if (stale > 0) {
    const text = `${formatNumber(stale)} of ${plural(nodes.length, 'server')} stopped answering`;
    items.push({ text, to: '/fleet', critical: true });
  }

  if (overview.stats.dlq > 0) {
    const failed = queues.filter((queue) => (queue.counts?.failed ?? 0) > 0);
    const only = failed.length === 1 ? failed[0] : undefined;
    const where = only ? ` in ${only.name}` : failed.length ? ` in ${failed.length} queues` : '';
    items.push({
      text: `${plural(overview.stats.dlq, 'failed job')}${where}`,
      to: only ? `/dlq?queue=${encodeURIComponent(only.name)}` : '/dlq',
    });
  }

  const served = servedQueues(overview);
  const idle = served
    ? queues.filter(
        (queue) =>
          !queue.paused && ready(queue) > 0 && !queue.counts.active && !served.has(queue.name)
      )
    : [];
  if (idle.length === 1) {
    const jobs = ready(idle[0]);
    items.push({
      text: `${plural(jobs, 'job is', 'jobs are')} waiting in ${idle[0].name} and no worker is connected`,
      to: queuePage(idle[0].name),
    });
  } else if (idle.length > 1) {
    const jobs = idle.reduce((total, queue) => total + ready(queue), 0);
    items.push({
      text: `${plural(jobs, 'job is', 'jobs are')} waiting in ${idle.length} queues with no worker connected`,
      to: '/workers',
    });
  }

  const paused = queues.filter((queue) => queue.paused && ready(queue) > 0);
  if (paused.length === 1) {
    items.push({
      text: `${paused[0].name} is paused with ${plural(ready(paused[0]), 'job')} waiting`,
      to: queuePage(paused[0].name),
    });
  } else if (paused.length > 1) {
    items.push({ text: `${paused.length} paused queues have jobs waiting`, to: '/queues' });
  }
  return items;
}
