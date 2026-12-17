import { Link } from 'react-router';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatNumber } from '@/lib/format';
import type { QueueGroupMeta, QueueGroupSnapshot } from '../application/QueueOperationsRepository';

export function QueueGroupReadback({ snapshot }: { snapshot: QueueGroupSnapshot }) {
  return (
    <>
      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-line p-3 text-xs sm:grid-cols-4 xl:grid-cols-5">
        <div>
          <dt className="text-faint">Status</dt>
          <dd className="mt-1">
            {snapshot.status ? (
              <StatusBadge status={snapshot.status} />
            ) : (
              <span className="font-mono text-faint">No pending jobs</span>
            )}
          </dd>
        </div>
        <Readback label="Jobs" value={snapshot.jobs} />
        <Readback label="Active" value={snapshot.active} />
        <Readback label="All grouped" value={snapshot.totalGrouped} />
        <Readback
          label="Rate"
          value={
            snapshot.rateLimit
              ? `${snapshot.rateLimit.max}/${snapshot.rateLimit.duration}ms`
              : 'None'
          }
        />
        <Readback label="Rate-limit TTL" value={formatRateLimitTtl(snapshot.rateLimitTtl)} />
        <Readback label="Concurrency" value={snapshot.concurrency ?? 'None'} />
        <Readback label="Paused" value={snapshot.paused ? 'Yes' : 'No'} />
        <Readback label="Priority counts" value={prioritySummary(snapshot.priorityCounts)} />
        <Readback label="Stored meta" value={metaSummary(snapshot.meta)} />
      </dl>
      <div className="mt-3 overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-line text-faint">
            <tr>
              <th className="px-3 py-2 font-medium">Pending group job</th>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 text-right font-medium">Priority</th>
              <th className="px-3 py-2 text-right font-medium">Delay</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.entries.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-4 text-center text-faint">
                  No pending jobs in this page.
                </td>
              </tr>
            ) : (
              snapshot.entries.map((job) => (
                <tr key={job.id} className="border-b border-line last:border-0">
                  <td className="px-3 py-2 font-mono">
                    <Link
                      to={`/job?id=${encodeURIComponent(job.id)}`}
                      aria-label={`Inspect grouped job ${job.id}`}
                      className="text-accent hover:underline"
                    >
                      {job.id}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-fg">{job.name}</td>
                  <td className="px-3 py-2 text-right font-mono">{job.priority}</td>
                  <td className="px-3 py-2 text-right font-mono">
                    {formatNumber(Math.round(job.delay))} ms
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Readback({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-faint">{label}</dt>
      <dd className="mt-1 font-mono text-fg">{value}</dd>
    </div>
  );
}

const formatRateLimitTtl = (ttl: number) =>
  ttl === -2 ? 'No active limit' : ttl === -1 ? 'No expiry' : `${ttl} ms`;

const metaSummary = (meta: QueueGroupMeta) => {
  const parts = [
    ...(meta.concurrency === undefined ? [] : [`concurrency ${meta.concurrency}`]),
    ...(meta.limit === undefined ? [] : [`limit ${meta.limit.max}/${meta.limit.duration}ms`]),
  ];
  return parts.length ? parts.join(' · ') : 'None';
};

const prioritySummary = (counts: Record<string, number>) => {
  const entries = Object.entries(counts).sort(([left], [right]) => Number(left) - Number(right));
  return entries.length
    ? entries.map(([priority, count]) => `${priority}: ${count}`).join(' · ')
    : 'None';
};
