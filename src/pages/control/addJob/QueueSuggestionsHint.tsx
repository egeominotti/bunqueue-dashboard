import { formatNumber } from '@/lib/format';

/** Says so when the queue field suggests only part of the queues on the server. */
export function QueueSuggestionsHint({ shown, total }: { shown: number; total?: number }) {
  if (total === undefined || total <= shown) return null;
  return (
    <p className="-mt-2 text-xs text-faint">
      Suggestions cover the first {formatNumber(shown)} of {formatNumber(total)} queues. Type any
      other queue name in full.
    </p>
  );
}
