import type { RefObject } from 'react';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/form';
import { SearchInput } from '@/components/ui/SearchInput';
import type { QueueSummaryFull } from '@/lib/bqTypes';
import { JOB_STATUSES, type JobSortOrder, type JobStatusFilter, selectionLabel } from './model';

export function JobsToolbar({
  queue,
  summary,
  status,
  sort = 'newest',
  search,
  searchRef,
  selectedTotal,
  selectedVisible,
  canPromote,
  bulkBusy,
  onQueue,
  onStatus,
  onSort,
  onSearch,
  onPromote,
  onClearSelection,
}: {
  queue: string;
  summary: QueueSummaryFull[];
  status: JobStatusFilter;
  sort?: JobSortOrder;
  search: string;
  searchRef?: RefObject<HTMLInputElement | null>;
  selectedTotal: number;
  selectedVisible: number;
  canPromote: boolean;
  bulkBusy: boolean;
  onQueue: (queue: string) => void;
  onStatus: (status: JobStatusFilter) => void;
  onSort?: (sort: JobSortOrder) => void;
  onSearch: (search: string) => void;
  onPromote: () => void;
  onClearSelection: () => void;
}) {
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full sm:w-48">
          <Select
            value={queue}
            aria-label="Queue"
            name="jobs-queue"
            autoComplete="off"
            onChange={(event) => onQueue(event.target.value)}
          >
            {queue && !summary.some((item) => item.name === queue) && (
              <option value={queue}>{queue}</option>
            )}
            {summary.map((item) => (
              <option key={item.name} value={item.name}>
                {item.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0 flex-1 sm:w-48 sm:flex-none">
          <Select
            aria-label="Job state"
            name="jobs-state"
            value={status}
            onChange={(event) => onStatus(event.target.value as JobStatusFilter)}
          >
            {JOB_STATUSES.map((item) => (
              <option key={item} value={item}>
                {item === 'all' ? 'All states' : item}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0 flex-1 sm:w-40 sm:flex-none">
          <Select
            aria-label="Sort order"
            name="jobs-sort"
            value={sort}
            onChange={(event) => onSort?.(event.target.value as JobSortOrder)}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </Select>
        </div>
        <SearchInput
          inputRef={searchRef}
          value={search}
          onChange={onSearch}
          placeholder="Filter this page by ID or name…"
          aria-label="Filter by job ID or name"
          clearLabel="Clear job filter"
          name="jobs-id-filter"
          autoComplete="off"
          wrapperClassName="w-full sm:ml-auto sm:w-auto sm:min-w-56 sm:flex-1 md:max-w-xs"
        />
      </div>
      {selectedTotal > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line-cyan bg-surface-active/80 px-4 py-2 font-mono text-xs">
          <span className="mr-1 font-semibold text-cyan">
            {selectionLabel(selectedVisible, selectedTotal)}
          </span>
          {canPromote ? (
            <Button size="sm" disabled={bulkBusy} onClick={onPromote}>
              Promote selected
            </Button>
          ) : (
            <span className="text-xs text-faint">
              {selectedVisible === 0
                ? 'The selected jobs are hidden by the filter — clear it to act on them.'
                : 'No actions apply to the selected job states.'}
            </span>
          )}
          <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={onClearSelection}>
            Clear selection
          </Button>
        </div>
      )}
    </>
  );
}
