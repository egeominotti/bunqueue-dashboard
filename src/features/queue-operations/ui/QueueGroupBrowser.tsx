import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { cn } from '@/lib/cn';
import {
  QUEUE_GROUP_STATUSES,
  type QueueGroupList,
  type QueueGroupStatus,
  type QueueOperationsRepository,
} from '../application/QueueOperationsRepository';
import type { QueueOperationRunner } from './QueueOperationsPanel';

export const GROUP_BROWSER_PAGE_SIZE = 25;

type StatusFilter = QueueGroupStatus | 'all';

/** Paged broker group discovery (`getGroups` / `getGroupsByStatus`) with per-status counts. */
export function QueueGroupBrowser({
  queue,
  repository,
  busy,
  run,
  selectedGroupId,
  onInspect,
  refreshToken = 0,
}: {
  queue: string;
  repository: QueueOperationsRepository;
  busy: string;
  run: QueueOperationRunner;
  selectedGroupId: string;
  onInspect: (groupId: string) => void;
  /** Bumped after every group mutation so a listed page never shows a stale status. */
  refreshToken?: number;
}) {
  const [listing, setListing] = useState<{
    filter: StatusFilter;
    page: number;
    list: QueueGroupList;
  } | null>(null);

  const load = (filter: StatusFilter, page: number) => {
    const start = page * GROUP_BROWSER_PAGE_SIZE;
    run(
      'Listing groups',
      (_isCurrent, signal) =>
        repository.groups(
          queue,
          filter === 'all' ? undefined : filter,
          start,
          start + GROUP_BROWSER_PAGE_SIZE - 1,
          signal
        ),
      (list) => setListing({ filter, page, list })
    );
  };

  // The runner refuses work while busy, so a reload requested by a mutation waits
  // for it to release; only an already listed page is re-read.
  const seenToken = useRef(refreshToken);
  const reloadPending = useRef(false);
  useEffect(() => {
    if (refreshToken !== seenToken.current) {
      seenToken.current = refreshToken;
      reloadPending.current = true;
    }
    if (!reloadPending.current || busy || !listing) return;
    reloadPending.current = false;
    load(listing.filter, listing.page);
  });

  const filter = listing?.filter ?? 'all';
  const list = listing?.list;
  const filteredTotal = list ? (filter === 'all' ? list.total : list.counts[filter]) : 0;
  const chips: { value: StatusFilter; label: string; count?: number }[] = [
    { value: 'all', label: 'All', count: list?.total },
    ...QUEUE_GROUP_STATUSES.map((status) => ({
      value: status,
      label: status,
      count: list?.counts[status],
    })),
  ];

  return (
    <div className="mb-4 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs text-faint">Groups with pending jobs</span>
        {chips.map((chip) => (
          <button
            key={chip.value}
            type="button"
            aria-pressed={listing !== null && filter === chip.value}
            disabled={Boolean(busy)}
            onClick={() => load(chip.value, 0)}
            className={cn(
              'rounded-md border px-2 py-1 font-mono text-[0.714rem] uppercase tracking-wide transition-colors disabled:opacity-50',
              listing !== null && filter === chip.value
                ? 'border-accent text-accent'
                : 'border-line text-muted hover:text-fg'
            )}
          >
            {chip.label}
            {chip.count !== undefined && <span className="ml-1.5 tnum">{chip.count}</span>}
          </button>
        ))}
        <Button
          size="sm"
          className="ml-auto"
          disabled={Boolean(busy)}
          onClick={() => load(filter, listing?.page ?? 0)}
        >
          {listing ? 'Refresh groups' : 'List groups'}
        </Button>
      </div>
      {list && (
        <>
          <div className="mt-3 overflow-x-auto rounded-md border border-line">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line text-faint">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Group
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Status
                  </th>
                  {filter !== 'all' && (
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Pending jobs
                    </th>
                  )}
                  <th scope="col" className="w-24 px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {list.groups.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-center text-faint">
                      {filter === 'all'
                        ? 'No group has pending jobs.'
                        : `No ${filter} group in this page.`}
                    </td>
                  </tr>
                ) : (
                  list.groups.map((group) => (
                    <tr
                      key={group.id}
                      className={cn(
                        'border-b border-line last:border-0',
                        group.id === selectedGroupId && 'bg-surface-active/55'
                      )}
                    >
                      <td className="px-3 py-2 font-mono text-fg">{group.id}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={group.status} />
                      </td>
                      {filter !== 'all' && (
                        <td className="px-3 py-2 text-right font-mono tnum">{group.count ?? 0}</td>
                      )}
                      <td className="px-3 py-2 text-right">
                        <Button
                          size="sm"
                          aria-label={`Inspect group ${group.id}`}
                          disabled={Boolean(busy)}
                          onClick={() => onInspect(group.id)}
                        >
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={listing.page}
            pageSize={GROUP_BROWSER_PAGE_SIZE}
            total={filteredTotal}
            onPageChange={(page) => load(filter, page)}
            label="groups"
          />
        </>
      )}
    </div>
  );
}
