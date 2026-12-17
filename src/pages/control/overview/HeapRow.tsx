import { memo } from 'react';
import { SegmentedBar } from '@/components/ui/SegmentedBar';

/**
 * Heap row of the Overview telemetry deck.
 *
 * Bunqueue runs on Bun (JavaScriptCore), whose `heapTotal` is the current heap
 * size rather than a capacity limit: it matches `heapUsed` on an idle broker and
 * can even be lower than it. A used/total ratio would paint a false pressure
 * warning, so the bar shows the heap as a share of resident memory, in a neutral
 * colour, and the text gives the heap size.
 */
export const HeapRow = memo(function HeapRow({
  memory,
}: {
  memory: { rss: number; heapUsed?: number | null };
}) {
  const rss = Number.isFinite(memory.rss) && memory.rss > 0 ? memory.rss : 0;
  const heap =
    memory.heapUsed != null && Number.isFinite(memory.heapUsed) && memory.heapUsed >= 0
      ? memory.heapUsed
      : null;
  const shown = heap ?? rss;
  return (
    <div className="grid min-h-[25px] grid-cols-[3rem_1fr_auto] items-center gap-2 pt-0.5 text-xs leading-5">
      <span className="text-muted">Heap</span>
      <SegmentedBar
        size="sm"
        widthClass="w-28 sm:w-32"
        ariaLabel={
          heap != null
            ? `Heap ${Math.round(heap)} MB of ${Math.round(rss)} MB resident memory`
            : `RSS memory ${Math.round(rss)} MB`
        }
        total={Math.max(1, rss, shown)}
        segments={[{ key: 'heap', value: shown, colorClass: 'bg-cyan', label: 'Heap' }]}
      />
      <span
        className="text-right text-[0.786rem] text-faint tnum"
        title={heap != null ? `RSS ${Math.round(rss)} MB` : undefined}
      >
        {`${Math.round(shown)}M`}
      </span>
    </div>
  );
});
