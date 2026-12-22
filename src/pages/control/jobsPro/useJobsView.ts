import { type Dispatch, type SetStateAction, useLayoutEffect, useRef, useState } from 'react';
import type { QueueSummaryFull } from '@/lib/bqTypes';
import {
  currentControlConnectionEpoch,
  useControlConnectionEpoch,
} from '@/lib/controlConnectionEpoch';
import { usePageSearchParams } from '@/lib/usePageSearchParams';
import { JOB_SORT_ORDERS, JOB_STATUSES, type JobSortOrder, type JobStatusFilter } from './model';

const EMPTY_SELECTION = new Set<string>();

/**
 * The URL owns queue and status, including history navigation on the same
 * mounted route. Page and selection are scoped to that view so old rows or
 * selected IDs cannot briefly become actionable under a different target.
 */
export function useJobsView(summary: QueueSummaryFull[] | null) {
  const [params, setParams] = usePageSearchParams();
  const requestedQueue = params.get('queue') ?? '';
  const requestedStatus = params.get('status') as JobStatusFilter | null;
  const requestedSort = params.get('sort') as JobSortOrder | null;
  const status =
    requestedStatus && JOB_STATUSES.includes(requestedStatus) ? requestedStatus : 'all';
  const sort: JobSortOrder =
    requestedSort && JOB_SORT_ORDERS.includes(requestedSort) ? requestedSort : 'newest';
  const queue =
    summary && !summary.some((item) => item.name === requestedQueue)
      ? (summary[0]?.name ?? '')
      : requestedQueue;
  const connectionEpoch = useControlConnectionEpoch();
  const listIdentity = JSON.stringify([connectionEpoch, queue, status, sort]);
  const [listState, setListState] = useState({ identity: listIdentity, generation: 0 });
  const [pagination, setPagination] = useState({ generation: -1, page: 0 });
  const [pageState, setPageState] = useState({ listGeneration: 0, page: 0, generation: 0 });
  const [selection, setSelection] = useState<{ generation: number; ids: Set<string> }>({
    generation: -1,
    ids: new Set(),
  });
  const listGeneration =
    listState.identity === listIdentity ? listState.generation : listState.generation + 1;
  if (listState.identity !== listIdentity) {
    setListState({ identity: listIdentity, generation: listGeneration });
  }
  const page = pagination.generation === listGeneration ? pagination.page : 0;
  const generation =
    pageState.listGeneration === listGeneration && pageState.page === page
      ? pageState.generation
      : pageState.generation + 1;
  if (pageState.listGeneration !== listGeneration || pageState.page !== page) {
    setPageState({ listGeneration, page, generation });
  }
  const latestListGen = useRef(listGeneration);
  const latestPageGen = useRef(generation);
  useLayoutEffect(() => {
    latestListGen.current = listGeneration;
    latestPageGen.current = generation;
  }, [listGeneration, generation]);
  const view = JSON.stringify([
    connectionEpoch,
    listGeneration,
    generation,
    queue,
    status,
    sort,
    page,
  ]);
  const selected = selection.generation === generation ? selection.ids : EMPTY_SELECTION;

  const setPage = (next: number) => {
    setPagination((previous) =>
      latestListGen.current === listGeneration &&
      currentControlConnectionEpoch() === connectionEpoch
        ? { generation: listGeneration, page: next }
        : previous
    );
  };
  const setSelected: Dispatch<SetStateAction<Set<string>>> = (next) => {
    setSelection((previous) => {
      if (
        latestPageGen.current !== generation ||
        currentControlConnectionEpoch() !== connectionEpoch
      )
        return previous;
      const current = previous.generation === generation ? previous.ids : EMPTY_SELECTION;
      return { generation, ids: typeof next === 'function' ? next(current) : next };
    });
  };

  // Canonicalize a missing or stale URL queue after discovery, while preserving
  // other query parameters. If discovery fails, an explicit URL target remains
  // usable instead of being replaced with a guessed queue.
  useLayoutEffect(() => {
    // Finish the default navigation before the browser can interact with new
    // options. A passive effect can reset a native selection between its input
    // and change events, before selectQueue receives the chosen value.
    if (!summary || requestedQueue === queue) return;
    const next = new URLSearchParams(params);
    if (queue) next.set('queue', queue);
    else next.delete('queue');
    setParams(next, { replace: true });
  }, [params, queue, requestedQueue, setParams, summary]);

  const selectQueue = (next: string) => {
    const updated = new URLSearchParams(params);
    if (next) updated.set('queue', next);
    else updated.delete('queue');
    setParams(updated, { replace: true });
  };
  const selectStatus = (next: JobStatusFilter) => {
    const updated = new URLSearchParams(params);
    if (next === 'all') updated.delete('status');
    else updated.set('status', next);
    setParams(updated, { replace: true });
  };
  const selectSort = (next: JobSortOrder) => {
    const updated = new URLSearchParams(params);
    if (next === 'newest') updated.delete('sort');
    else updated.set('sort', next);
    setParams(updated, { replace: true });
  };
  return {
    queue,
    status,
    sort,
    page,
    view,
    selected,
    setSelected,
    setPage,
    selectQueue,
    selectStatus,
    selectSort,
  };
}
