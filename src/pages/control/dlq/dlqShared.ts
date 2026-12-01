import { bq } from '@/lib/bq';
import type { DlqEntryFull, DlqStatsFull } from '@/lib/bqTypes';

export interface DlqPageSnapshot {
  queue: string;
  page: number;
  entries: DlqEntryFull[];
  total: number;
  stats: DlqStatsFull | null;
  statsError: string | null;
}

export function safeIso(ts: number): string {
  const date = new Date(ts);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

export async function fetchDlqPage(
  queue: string,
  page: number,
  pageSize: number,
  signal: AbortSignal
): Promise<DlqPageSnapshot> {
  if (!queue) {
    return { queue, page, entries: [], total: 0, stats: null, statsError: null };
  }
  const [list, statsResult] = await Promise.all([
    bq.dlq(queue, pageSize, page * pageSize, signal),
    bq
      .dlqStats(queue, signal)
      .then((result) => ({ stats: result.stats, error: null as string | null }))
      .catch((statsError: unknown) => ({
        stats: null,
        error: (statsError as Error).message || 'Unknown error',
      })),
  ]);
  return {
    queue,
    page,
    entries: list.entries ?? [],
    total: list.total ?? 0,
    stats: statsResult.stats,
    statsError: statsResult.error,
  };
}
