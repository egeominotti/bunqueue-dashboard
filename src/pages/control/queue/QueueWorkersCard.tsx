import { useCallback } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { IconArrowRight } from '@/components/ui/icons';
import { Pagination } from '@/components/ui/Pagination';
import { SafeLink } from '@/components/ui/SafeLink';
import { bq } from '@/lib/bq';
import type { QueueWorkerFull } from '@/lib/bqTypes';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';

const QUEUE_WORKERS_PAGE_SIZE = 10;

interface QueueRuntimeInfo {
  queue: string;
  workers: QueueWorkerFull[];
  priorityRows: Array<readonly [number, number]>;
}

function isValidQueueWorker(value: unknown): value is QueueWorkerFull {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<QueueWorkerFull>;
  return typeof candidate.id === 'string' && candidate.id.length > 0;
}

async function loadQueueRuntimeInfo(queue: string, signal: AbortSignal): Promise<QueueRuntimeInfo> {
  const [workersRes, priorityRes] = await Promise.all([
    bq.queueWorkers(queue, signal).catch(() => null),
    bq.queuePriorityCounts(queue, signal).catch(() => null),
  ]);
  const workers = Array.isArray(workersRes?.workers)
    ? workersRes.workers.filter(isValidQueueWorker)
    : [];
  const rawCounts = priorityRes?.counts ?? {};
  const priorityRows = Object.entries(rawCounts)
    .map(([priority, count]) => [Number(priority), count] as const)
    .filter(
      ([priority, count]) => Number.isFinite(priority) && typeof count === 'number' && count > 0
    )
    .sort((left, right) => right[0] - left[0]);
  return { queue, workers, priorityRows };
}

/**
 * Compact Bunqueue 2.9.23 panel showing active workers subscribed to this queue
 * and non-zero priority buckets. Gracefully hides when endpoints are absent
 * (e.g. 404 on older brokers) or return no active rows.
 */
export function QueueWorkersCard({ queue }: { queue: string }) {
  const fetcher = useCallback(
    (signal: AbortSignal) => loadQueueRuntimeInfo(queue, signal),
    [queue]
  );
  const { data } = usePolledData(fetcher, [queue], { intervalMs: 10_000 });
  const info = data?.queue === queue ? data : null;
  const [page, setPage] = useScopedState(queue, 0);
  const start = page * QUEUE_WORKERS_PAGE_SIZE;
  if (!info || (info.workers.length === 0 && info.priorityRows.length === 0)) return null;

  return (
    <Card className="mb-6">
      <CardHeader
        title="Queue workers & priority buckets"
        action={
          <SafeLink
            to="/workers"
            className="flex items-center gap-1 rounded text-xs text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            All workers <IconArrowRight className="size-3.5" />
          </SafeLink>
        }
      />
      {info.workers.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[0.786rem] uppercase tracking-wider text-faint">
                <th className="py-2 pr-4 font-medium">Worker</th>
                <th className="px-3 py-2 text-right font-medium">Concurrency</th>
                <th className="px-3 py-2 text-right font-medium">Active</th>
                <th className="px-3 py-2 text-right font-medium">Processed</th>
                <th className="py-2 pl-3 text-right font-medium">Failed</th>
              </tr>
            </thead>
            <tbody>
              {info.workers.slice(start, start + QUEUE_WORKERS_PAGE_SIZE).map((worker) => (
                <tr key={worker.id} className="border-b border-line last:border-0">
                  <td className="py-2 pr-4">
                    <div className="font-medium text-fg">{worker.name || 'worker'}</div>
                    <div className="flex items-center gap-1 font-mono text-[0.786rem] text-faint">
                      <span className="max-w-48 truncate" title={worker.id}>
                        {worker.id}
                      </span>
                      <CopyButton value={worker.id} />
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tnum text-muted">
                    {formatNumber(worker.concurrency)}
                  </td>
                  <td className="px-3 py-2 text-right tnum text-blue-400 light:text-blue-700">
                    {formatNumber(worker.activeJobs)}
                  </td>
                  <td className="px-3 py-2 text-right tnum text-muted">
                    {formatNumber(worker.processedJobs)}
                  </td>
                  <td
                    className={cn(
                      'py-2 pl-3 text-right tnum',
                      worker.failedJobs > 0 ? 'text-danger' : 'text-muted'
                    )}
                  >
                    {formatNumber(worker.failedJobs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={page}
            pageSize={QUEUE_WORKERS_PAGE_SIZE}
            total={info.workers.length}
            onPageChange={setPage}
            label="workers"
          />
        </div>
      )}
      {info.priorityRows.length > 0 && (
        <div className={cn(info.workers.length > 0 && 'mt-4 border-t border-line pt-3')}>
          <div className="mb-2 text-[0.786rem] font-medium uppercase tracking-wider text-faint">
            Active priority buckets
          </div>
          <div className="flex flex-wrap gap-2">
            {info.priorityRows.map(([priority, count]) => (
              <span
                key={priority}
                className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2.5 py-1 font-mono text-xs text-fg"
              >
                <span className="text-muted">p{priority}</span>
                <span className="tnum font-semibold text-accent">{formatNumber(count)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
