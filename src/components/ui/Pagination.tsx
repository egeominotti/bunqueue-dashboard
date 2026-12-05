import { useEffect } from 'react';
import { formatNumber } from '@/lib/format';

export function Pagination({
  page,
  pageSize,
  total,
  hasNext,
  onPageChange,
  label = 'items',
  className,
}: {
  page: number;
  pageSize: number;
  total?: number;
  hasNext?: boolean;
  onPageChange: (page: number) => void;
  label?: string;
  className?: string;
}) {
  const knownTotal = total != null;
  const pageCount = knownTotal ? Math.max(1, Math.ceil(total / pageSize)) : undefined;

  useEffect(() => {
    if (knownTotal && page > (pageCount as number) - 1) onPageChange((pageCount as number) - 1);
  }, [knownTotal, page, pageCount, onPageChange]);

  const shownPage = knownTotal ? Math.min(page, (pageCount as number) - 1) : page;
  const start = shownPage * pageSize;
  const canPrev = shownPage > 0;
  const canNext = knownTotal ? shownPage < (pageCount as number) - 1 : !!hasNext;

  if (!canPrev && !canNext) return null;

  const summary = knownTotal
    ? (total as number) === 0
      ? `No ${label}`
      : `${formatNumber(start + 1)}–${formatNumber(Math.min(start + pageSize, total as number))} of ${formatNumber(total as number)} ${label}`
    : `Page ${shownPage + 1}`;

  return (
    <div
      className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-[0.786rem] text-faint ${className ?? ''}`}
    >
      <span className="tnum">{summary}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!canPrev}
          onClick={() => onPageChange(shownPage - 1)}
          className="rounded-sm border border-line bg-bg px-2 py-0.5 text-[0.786rem] text-muted transition-colors hover:border-line-cyan hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40 disabled:hover:border-line disabled:hover:text-muted"
        >
          Previous
        </button>
        <span className="rounded-sm border border-line-cyan bg-surface-active px-2 py-0.5 text-[0.786rem] font-semibold text-cyan tnum">
          {knownTotal ? `${shownPage + 1} / ${pageCount}` : shownPage + 1}
        </span>
        <button
          type="button"
          disabled={!canNext}
          onClick={() => onPageChange(shownPage + 1)}
          className="rounded-sm border border-line bg-bg px-2 py-0.5 text-[0.786rem] text-muted transition-colors hover:border-line-cyan hover:text-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40 disabled:hover:border-line disabled:hover:text-muted"
        >
          Next
        </button>
      </div>
    </div>
  );
}
