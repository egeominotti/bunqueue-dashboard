import { memo, useMemo } from 'react';
import { Button, IconButton } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { EmptyState, LoadingState } from '@/components/ui/feedback';
import { IconDownload } from '@/components/ui/icons';
import { SafeLink } from '@/components/ui/SafeLink';
import { bq } from '@/lib/bq';
import type { JobFull } from '@/lib/bqTypes';
import { downloadJson } from '@/lib/exportFile';
import { formatDateTime } from '@/lib/format';
import { JobActionsPanel } from '../job/JobActionsPanel';
import { JobBackoff } from '../job/JobBackoff';
import { JobChildren } from '../job/JobChildren';
import { JobDataEditor, jobDataReadOnlyReason } from '../job/JobDataEditor';
import { JobLogs } from '../job/JobLogs';
import { JobStreamPanel } from '../job/JobStreamPanel';
import { JobTimeline } from '../job/JobTimeline';
import type { JobLookup } from './createJobLookup';
import { JobSummary } from './JobMetadataGrid';
import { buildStacktracePreview } from './jobValidation';
import type { InspectorResult, JobAction } from './types';

interface JobInspectorContentProps {
  job: JobFull | null;
  result: InspectorResult;
  resultError: string | null;
  loading: boolean;
  notFound: boolean;
  busy: boolean;
  lookup: JobLookup;
  act: JobAction;
}

function lastError(job: JobFull): { message: string; attempt?: number; timestamp?: number } | null {
  const timeline = job.timeline ?? [];
  for (let index = timeline.length - 1; index >= 0; index--) {
    const entry = timeline[index];
    if (entry.state === 'failed' && entry.error) {
      return { message: entry.error, attempt: entry.attempt, timestamp: entry.timestamp };
    }
  }
  if (job.failedReason) return { message: job.failedReason };
  return null;
}

export const JobInspectorContent = memo(function JobInspectorContent({
  job,
  result,
  resultError,
  loading,
  notFound,
  busy,
  lookup,
  act,
}: JobInspectorContentProps) {
  const stacktrace = job?.stacktrace;
  const stackPreview = useMemo(
    () => (stacktrace?.length ? buildStacktracePreview(stacktrace) : null),
    [stacktrace]
  );
  if (loading && !job) return <LoadingState label="Loading job…" />;
  if (notFound) {
    return (
      <EmptyState title="Job not found" hint="Check the ID, or the job may have been removed." />
    );
  }
  if (!job) {
    return (
      <EmptyState
        title="No job loaded"
        hint="Enter a job ID above to inspect it."
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <SafeLink
              to="/jobs"
              className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Browse jobs
            </SafeLink>
            <SafeLink
              to="/search"
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Global search
            </SafeLink>
          </div>
        }
      />
    );
  }

  const state = job.state;
  const error = lastError(job);
  const hasChildren = (job.childrenIds?.length ?? 0) > 0;
  const dataReadOnlyReason = jobDataReadOnlyReason(state, job);
  // For a failed job the error is the story; show it before data and result.
  const failureFirst = state === 'failed';
  const errorCopyText = [error?.message, stackPreview?.text].filter(Boolean).join('\n\n');
  const errorCard =
    error || stackPreview ? (
      <Card>
        <CardHeader
          title="Error"
          action={errorCopyText ? <CopyButton value={errorCopyText} /> : undefined}
        />
        {error && (
          <div className="mb-3">
            <p className="text-sm text-danger">{error.message}</p>
            <p className="mt-1 text-[0.786rem] text-faint">
              {error.attempt != null ? `Attempt ${error.attempt} · ` : ''}
              {formatDateTime(error.timestamp)}
            </p>
          </div>
        )}
        {stackPreview && (
          <>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 font-mono text-xs text-danger/90">
              {stackPreview.text}
            </pre>
            {stackPreview.truncated && (
              <p className="mt-2 text-xs text-faint">
                Stack preview truncated ({stackPreview.displayedLines} of {stackPreview.totalLines}{' '}
                lines, 262,144 characters maximum). Download JSON for the complete stored stack.
              </p>
            )}
          </>
        )}
      </Card>
    ) : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <JobSummary job={job} />
        {failureFirst && errorCard}

        <JobDataEditor
          key={`data-${job.id}`}
          data={job.data}
          busy={busy}
          editable={dataReadOnlyReason === null}
          readOnlyReason={dataReadOnlyReason ?? undefined}
          onSave={(parsed) => act('Data', () => bq.updateJobData(job.id, parsed))}
        />

        {(state === 'completed' || result.checkpoint) && (
          <ResultCard
            jobId={job.id}
            state={state}
            result={result}
            resultError={resultError}
            loading={loading}
            onRetry={() => lookup(job.id, 'id')}
          />
        )}

        {!failureFirst && errorCard}
        <JobStreamPanel key={`stream-${job.id}`} jobId={job.id} jobState={state} />
        <JobLogs key={`logs-${job.id}`} jobId={job.id} />
        {hasChildren && <JobChildren key={`children-${job.id}`} jobId={job.id} />}
        <JobTimeline timeline={job.timeline} />
        <JobBackoff job={job} />
      </div>

      {/* Source order brings actions directly under the header on mobile. */}
      <div className="order-first lg:order-none">
        <JobActionsPanel
          job={job}
          busy={busy}
          act={act}
          onRefresh={() => void lookup(job.id, 'id')}
        />
      </div>
    </div>
  );
});

/** Explains a checkpoint `returnvalue`, which Bunqueue reports for every unfinished job. */
export function checkpointNote(state: string | undefined): string {
  if (state === 'active') {
    return 'Latest durable checkpoint emitted by the running processor. The final result replaces it when the job completes.';
  }
  if (state === 'failed') {
    return 'Last durable checkpoint saved before the job failed. The job produced no final result.';
  }
  return 'Last durable checkpoint saved by an earlier attempt. The final result replaces it when the job completes.';
}

function ResultCard({
  jobId,
  state,
  result,
  resultError,
  loading,
  onRetry,
}: {
  jobId: string;
  state: string | undefined;
  result: InspectorResult;
  resultError: string | null;
  loading: boolean;
  onRetry: () => void;
}) {
  const hasValue = result.fetched && result.value !== undefined && result.value !== null;
  const serialized = useMemo(
    () => (hasValue ? JSON.stringify(result.value ?? null, null, 2) : ''),
    [hasValue, result.value]
  );
  return (
    <Card>
      <CardHeader
        title={result.checkpoint ? 'Checkpoint result' : 'Result'}
        action={
          hasValue ? (
            <JsonToolbar
              value={result.value}
              serialized={serialized}
              filename={`job-${jobId}-result`}
            />
          ) : undefined
        }
      />
      {hasValue && result.checkpoint && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-faint">{checkpointNote(state)}</p>
          {state === 'active' && (
            <Button size="sm" disabled={loading} onClick={onRetry}>
              Refresh checkpoint
            </Button>
          )}
        </div>
      )}
      {hasValue ? (
        <pre className="max-h-64 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-xs text-muted">
          {serialized}
        </pre>
      ) : resultError ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-danger">Couldn't load result — {resultError}</p>
          <Button size="sm" disabled={loading} onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : (
        <p className="text-xs text-faint">No result stored for this job.</p>
      )}
    </Card>
  );
}

function JsonToolbar({
  value,
  serialized,
  filename,
}: {
  value: unknown;
  serialized: string;
  filename: string;
}) {
  return (
    <div className="flex items-center gap-1">
      <CopyButton value={serialized} />
      <IconButton
        aria-label="Download JSON"
        title="Download JSON"
        onClick={() => downloadJson(filename, value ?? null)}
      >
        <IconDownload className="size-3.5" />
      </IconButton>
    </div>
  );
}
