import { Card } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { SafeLink } from '@/components/ui/SafeLink';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { JobFull } from '@/lib/bqTypes';
import { formatDateTime, formatDuration } from '@/lib/format';

function formatRepeat(repeat: NonNullable<JobFull['repeat']>): string {
  const parts: string[] = [];
  if (repeat.pattern) parts.push(`cron ${repeat.pattern}`);
  if (repeat.every != null) parts.push(`every ${formatDuration(repeat.every)}`);
  if (repeat.count != null || repeat.limit != null) {
    parts.push(`run ${repeat.count ?? 0}${repeat.limit != null ? ` / ${repeat.limit}` : ''}`);
  }
  return parts.join(' · ') || 'configured';
}

function formatDedup(job: JobFull): string | null {
  const parts: string[] = [];
  if (job.deduplicationTtl != null) parts.push(`TTL ${formatDuration(job.deduplicationTtl)}`);
  if (job.deduplicationExtend) parts.push('extend');
  if (job.deduplicationReplace) parts.push('replace');
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function JobSummary({ job }: { job: JobFull }) {
  const dedup = formatDedup(job);
  const tags = Array.isArray(job.tags) ? job.tags.filter((t) => typeof t === 'string' && t) : [];
  const hasFlags = Boolean(job.lifo || job.durable || job.manuallyParked || tags.length > 0);
  const progressText = job.progressMessage
    ? `${job.progress ?? 0}% — ${job.progressMessage}`
    : `${job.progress ?? 0}%`;

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <div className="truncate font-mono text-sm text-fg">{job.id}</div>
            <CopyButton value={job.id} />
          </div>
          {job.queue && (
            <SafeLink
              to={`/queues/${encodeURIComponent(job.queue)}`}
              className="mt-1 inline-block rounded font-mono text-xs text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {job.queue}
            </SafeLink>
          )}
        </div>
        <StatusBadge status={job.state ?? 'unknown'} />
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <KeyValue label="Priority" value={String(job.priority ?? 0)} />
        <KeyValue label="Name" value={job.name ?? 'default'} />
        <KeyValue label="Attempts" value={`${job.attempts ?? 0} / ${job.maxAttempts ?? '?'}`} />
        <KeyValue label="Progress" value={progressText} />
        <KeyValue label="Created" value={formatDateTime(job.createdAt)} />
        <KeyValue label="Started" value={formatDateTime(job.startedAt ?? undefined)} />
        <KeyValue label="Completed" value={formatDateTime(job.completedAt ?? undefined)} />
        <KeyValue
          label="Duration"
          value={formatDuration(
            job.startedAt && job.completedAt ? job.completedAt - job.startedAt : undefined
          )}
        />
        <div>
          <dt className="text-[0.786rem] uppercase tracking-wider text-faint">Custom ID</dt>
          <dd className="flex items-center gap-1 text-fg">
            <span className="truncate font-mono">{job.customId ?? '—'}</span>
            {job.customId && <CopyButton value={job.customId} />}
          </dd>
        </div>
        {job.parentId && (
          <div>
            <dt className="text-[0.786rem] uppercase tracking-wider text-faint">Parent job</dt>
            <dd className="flex items-center gap-1">
              <SafeLink
                to={`/job?id=${encodeURIComponent(job.parentId)}`}
                className="truncate rounded font-mono text-xs text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {job.parentId}
              </SafeLink>
            </dd>
          </div>
        )}
        {job.groupId && <KeyValue label="Group ID" value={job.groupId} mono />}
        {job.cronName && <KeyValue label="Cron" value={job.cronName} mono />}
        {job.uniqueKey && (
          <div>
            <dt className="text-[0.786rem] uppercase tracking-wider text-faint">Unique key</dt>
            <dd className="flex items-center gap-1 text-fg">
              <span className="truncate font-mono text-xs">{job.uniqueKey}</span>
              <CopyButton value={job.uniqueKey} />
            </dd>
          </div>
        )}
        {job.timeout != null && <KeyValue label="Timeout" value={formatDuration(job.timeout)} />}
        {job.ttl != null && <KeyValue label="TTL" value={formatDuration(job.ttl)} />}
        {job.stallTimeout != null && (
          <KeyValue label="Stall timeout" value={formatDuration(job.stallTimeout)} />
        )}
        {job.repeat && <KeyValue label="Repeat" value={formatRepeat(job.repeat)} />}
        {dedup && <KeyValue label="Deduplication" value={dedup} />}
      </dl>

      {hasFlags && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
          {job.lifo && (
            <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[0.786rem] font-medium text-muted">
              LIFO
            </span>
          )}
          {job.durable && (
            <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[0.786rem] font-medium text-success">
              Durable
            </span>
          )}
          {job.manuallyParked && (
            <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-[0.786rem] font-medium text-warning">
              Manually parked
            </span>
          )}
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-[0.786rem] text-fg"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

function KeyValue({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.786rem] uppercase tracking-wider text-faint">{label}</dt>
      <dd className={mono ? 'truncate font-mono text-xs text-fg' : 'break-words text-fg'}>
        {value}
      </dd>
    </div>
  );
}
