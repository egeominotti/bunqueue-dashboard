import { useCallback, useState } from 'react';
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

export interface DlqViewSelection {
  connKey: string;
  queue: string;
  page: number;
  reason: string;
  search: string;
  expanded: Set<string>;
}

const EMPTY_EXPANDED = new Set<string>();

export const freshDlqSelection = (connKey: string, queue = ''): DlqViewSelection => ({
  connKey,
  queue,
  page: 0,
  reason: 'all',
  search: '',
  expanded: EMPTY_EXPANDED,
});

export function useDlqSelection(connKey: string) {
  const [selection, setSelection] = useState<DlqViewSelection>(() => freshDlqSelection(connKey));
  const active = selection.connKey === connKey ? selection : freshDlqSelection(connKey);

  const update = useCallback(
    (patch: (current: DlqViewSelection) => DlqViewSelection) => {
      setSelection((current) =>
        patch(current.connKey === connKey ? current : freshDlqSelection(connKey))
      );
    },
    [connKey]
  );

  const resetQueue = useCallback(
    (queue = '') => setSelection(freshDlqSelection(connKey, queue)),
    [connKey]
  );

  const setPage = useCallback(
    (page: number) => update((current) => ({ ...current, page, expanded: EMPTY_EXPANDED })),
    [update]
  );

  const setReason = useCallback(
    (reason: string) => update((current) => ({ ...current, reason })),
    [update]
  );

  const setSearch = useCallback(
    (search: string) => update((current) => ({ ...current, search })),
    [update]
  );

  const toggleExpanded = useCallback(
    (key: string) =>
      update((current) => {
        const next = new Set(current.expanded);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return { ...current, expanded: next };
      }),
    [update]
  );

  return { ...active, resetQueue, setPage, setReason, setSearch, toggleExpanded };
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
