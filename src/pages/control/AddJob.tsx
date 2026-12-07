import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { toast } from '@/components/dashboard/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Field, Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/PageHeader';
import { bq, bulkJobPayloadBudgetError } from '@/lib/bq';
import type { CloneJobState } from '@/lib/cloneJob';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { useServerActionGuard } from '@/lib/useServerActionGuard';
import { AddJobCard } from './addJob/AddJobCard';
import { AddJobOptionsCard } from './addJob/AddJobOptionsCard';
import {
  type AddJobFormValues,
  buildAddJobSubmission,
  initialAddJobValues,
} from './addJob/formModel';
import { acceptedBulkIds, acceptedJobId, createdSummary } from './addJob/responses';

export {
  MAX_JOB_DATA_BYTES,
  MAX_JOB_DATA_CHARS,
  parseJobData,
  utf8ByteLength,
} from './addJob/data';
export type { AddJobCloneDefaults } from './addJob/options';
export {
  addJobCloneDefaults,
  parseAddJobNumbers,
  parseRepeat,
  queueNameError,
  resolveBackoff,
} from './addJob/options';
export { acceptedBulkIds, acceptedJobId, createdSummary } from './addJob/responses';

interface AddJobResult {
  ok: boolean;
  msg: string;
  id?: string;
}

export function AddJob() {
  const {
    data: queues,
    error: queueDiscoveryError,
    refetch: refetchQueues,
  } = usePolledData((signal) => bq.queues(500, 0, signal), [], { intervalMs: 30000 });
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const clone = (location.state as Partial<CloneJobState> | null)?.clone;
  const initialQueue = searchParams.get('queue')?.trim() || undefined;

  return (
    <div>
      <PageHeader
        title="Add Job"
        description="Enqueue a job with full options."
        actions={
          <Link
            to="/jobs/bulk-add"
            className="rounded-lg border border-line px-3 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-fg"
          >
            Bulk import
          </Link>
        }
      />
      <AddJobForm
        key={`${location.key}:${initialQueue ?? ''}`}
        clone={clone}
        initialQueue={initialQueue}
        queueNames={(queues?.queues ?? []).map((queue) => queue.name)}
        queueTotal={queues?.total}
        queueDiscoveryError={queueDiscoveryError}
        onRetryQueues={() => void refetchQueues()}
      />
    </div>
  );
}

function AddJobForm({
  clone,
  initialQueue,
  queueNames,
  queueTotal,
  queueDiscoveryError,
  onRetryQueues,
}: {
  clone?: CloneJobState['clone'];
  initialQueue?: string;
  queueNames: string[];
  queueTotal?: number;
  queueDiscoveryError: Error | null;
  onRetryQueues: () => void;
}) {
  const [values, setValues] = useState<AddJobFormValues>(() =>
    initialAddJobValues(clone, initialQueue)
  );
  const actionGuard = useServerActionGuard('add-job');
  const [busy, setBusy] = useScopedState(actionGuard.scopeKey, false);
  const [result, setResult] = useScopedState<AddJobResult | null>(actionGuard.scopeKey, null);
  const [jsonError, setJsonError] = useScopedState<string | null>(actionGuard.scopeKey, null);
  const setValue = <K extends keyof AddJobFormValues>(key: K, value: AddJobFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    setResult(null);
    setJsonError(null);
    const submission = buildAddJobSubmission(values);
    if (!submission.ok) {
      if (submission.field === 'data') setJsonError(submission.msg);
      else setResult({ ok: false, msg: submission.msg });
      return;
    }

    const lease = actionGuard.begin();
    if (!lease) return;
    setBusy(true);
    const { target, body, count } = submission;
    const requiresBulkTransport =
      body.groupMaxSize !== undefined ||
      body.stallTimeout !== undefined ||
      body.stackTraceLimit !== undefined ||
      body.dedup !== undefined;

    try {
      if (count === 1 && !requiresBulkTransport) {
        const response = await bq.addJob(target, body);
        const id = acceptedJobId(response);
        if (!lease.isCurrent()) return;
        setResult({
          ok: true,
          id,
          msg: `Accepted job ID ${id} (it may be an existing deduplicated job)`,
        });
        toast.success('Job submission accepted', `${target} · ${id}`);
      } else {
        const bodies = Array.from({ length: count }, () => body);
        const payloadError = bulkJobPayloadBudgetError(bodies);
        if (payloadError) {
          if (lease.isCurrent()) setResult({ ok: false, msg: payloadError });
          return;
        }
        const response = await bq.addJobsBulk(target, bodies);
        const ids = acceptedBulkIds(response, count);
        if (!lease.isCurrent()) return;
        if (count === 1) {
          const id = ids[0];
          setResult({
            ok: true,
            id,
            msg: `Accepted 1 job submission; server returned 1 distinct job ID (${id}) — Accepted job ID ${id} (it may be an existing deduplicated job)`,
          });
          toast.success('Job submission accepted', `${target} · ${id}`);
        } else {
          const summary = createdSummary(new Set(ids).size, count);
          setResult(summary);
          toast.success(summary.msg, `in ${target}`);
        }
      }
    } catch (caught) {
      if (!lease.isCurrent()) return;
      setResult({ ok: false, msg: (caught as Error).message });
      toast.error('Add job failed', (caught as Error).message);
    } finally {
      if (lease.finish()) setBusy(false);
    }
  };

  return (
    <>
      {clone && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/[0.06] px-4 py-2 text-sm text-accent">
          Pre-filled from an existing job. Review the data and options, then enqueue a fresh job.
        </div>
      )}
      <form
        className="grid grid-cols-1 gap-6 lg:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <AddJobCard
          values={values}
          setValue={setValue}
          queueNames={queueNames}
          queueTotal={queueTotal}
          queueDiscoveryError={queueDiscoveryError}
          onRetryQueues={onRetryQueues}
          jsonError={jsonError}
          setJsonError={setJsonError}
        />
        <AddJobOptionsCard values={values} setValue={setValue} />
        <div className="flex flex-wrap items-end gap-3 lg:col-span-2">
          <div className="w-28">
            <Field label="Count" hint="1–10000">
              <Input
                type="number"
                min={1}
                max={10000}
                step={1}
                name="count"
                value={values.count}
                onChange={(event) => setValue('count', event.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" variant="accent" disabled={busy}>
            {busy ? 'Adding…' : 'Add job'}
          </Button>
          {result && (
            <span
              role={result.ok ? 'status' : 'alert'}
              className={
                result.ok
                  ? 'inline-flex flex-wrap items-center gap-2 text-sm text-success'
                  : 'text-sm text-danger'
              }
            >
              <span>{result.msg}</span>
              {result.ok && result.id && (
                <>
                  <CopyButton value={result.id} />
                  <Link
                    to={`/job?id=${encodeURIComponent(result.id)}`}
                    className="font-medium text-accent underline underline-offset-2 hover:text-fg"
                  >
                    Inspect →
                  </Link>
                </>
              )}
            </span>
          )}
        </div>
      </form>
    </>
  );
}
