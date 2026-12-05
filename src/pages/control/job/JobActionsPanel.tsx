import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Input, Toggle } from '@/components/ui/form';
import { bq } from '@/lib/bq';
import type { JobFull } from '@/lib/bqTypes';
import {
  FLOW_COMPLETED_REQUEUE_UNAVAILABLE,
  FLOW_DELETION_UNAVAILABLE,
  FLOW_DLQ_RETRY_UNAVAILABLE,
} from '@/lib/flowMutationSafety';
import { actionGates } from '@/lib/jobActions';
import {
  type JobNumberKind,
  MAX_DELAY_MS,
  MAX_GROUP_PRIORITY,
  parseJobActionNumber,
} from './jobActionValidation';
import { ProgressAction, WaitForJobAction } from './WaitForJobAction';

export { parseFailureStack, parseJobActionNumber } from './jobActionValidation';

type Act = (label: string, fn: () => Promise<unknown>, confirmMsg?: string) => void;

const WAITABLE_STATES = new Set([
  'waiting',
  'prioritized',
  'active',
  'delayed',
  'waiting-children',
  'paused',
]);

/**
 * State-gated action rail for a single job. Reads the shared actionGates() so it
 * never drifts from JobsPro on what's legal, and routes every mutation through
 * active jobs only expose progress: state-changing controls cannot cancel the
 * running worker in v2.9.23 and could otherwise create duplicate processing side effects.
 */
export function JobActionsPanel({
  job,
  busy,
  act,
  onRefresh,
}: {
  job: JobFull;
  busy: boolean;
  act: Act;
  onRefresh?: () => void;
}) {
  const gates = actionGates(job.state);
  const canWait = job.state != null && WAITABLE_STATES.has(job.state);
  const hasAnyAction =
    gates.promote || gates.setPriority || gates.setDelay || job.state === 'active' || canWait;

  return (
    <Card>
      <CardHeader title="Actions" />
      <div className="flex flex-col gap-2">
        {gates.promote && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => act('Promote', () => bq.promoteJob(job.id))}
          >
            Promote (run now)
          </Button>
        )}
        {job.state === 'failed' && (
          <p
            role="note"
            className="rounded-lg border border-warning/30 bg-warning/5 p-2 text-xs text-warning"
          >
            {FLOW_DLQ_RETRY_UNAVAILABLE}
          </p>
        )}
        {job.state === 'completed' && (
          <p
            role="note"
            className="rounded-lg border border-warning/30 bg-warning/5 p-2 text-xs text-warning"
          >
            {FLOW_COMPLETED_REQUEUE_UNAVAILABLE}
          </p>
        )}
        {job.state === 'active' && (
          <>
            <p
              role="note"
              className="rounded-lg border border-warning/30 bg-warning/5 p-2 text-xs text-warning"
            >
              Active-job state changes are unavailable: Bunqueue cannot stop the worker that is
              already processing this job, so retrying, delaying, discarding or failing it here
              could run side effects twice.
            </p>
            <ProgressAction
              disabled={busy}
              onSubmit={(n, message) =>
                act('Progress', () => bq.setJobProgress(job.id, n, message))
              }
            />
          </>
        )}
        {gates.setPriority && (
          <PriorityAction
            disabled={busy}
            grouped={Boolean(job.groupId)}
            onSubmit={(priority, lifo) =>
              act('Priority', () => bq.changePriority(job.id, priority, lifo))
            }
          />
        )}
        {gates.setDelay && (
          <InlineNumber
            label="Set delay (ms)"
            cta="Delay"
            kind="delay"
            disabled={busy}
            onSubmit={(n) => act('Delay', () => bq.changeDelay(job.id, n))}
          />
        )}
        {canWait && (
          <WaitForJobAction key={job.id} jobId={job.id} disabled={busy} onRefresh={onRefresh} />
        )}
        <p role="note" className="text-xs text-faint">
          Cancel/delete/discard: {FLOW_DELETION_UNAVAILABLE}
        </p>
        {!hasAnyAction && (
          <p className="text-xs text-faint">
            No actions available for a job in state "{job.state ?? 'unknown'}".
          </p>
        )}
      </div>
    </Card>
  );
}

function InlineNumber({
  label,
  cta,
  kind,
  disabled,
  onSubmit,
}: {
  label: string;
  cta: string;
  kind: Exclude<JobNumberKind, 'priority'>;
  disabled: boolean;
  onSubmit: (n: number) => void;
}) {
  const [v, setV] = useState('');
  const parsed = parseJobActionNumber(v, kind);
  return (
    // A real <form> so Enter in the field submits, same as clicking the button.
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && parsed.ok) onSubmit(parsed.value);
      }}
    >
      <Input
        type="number"
        min={0}
        max={kind === 'progress' ? 100 : MAX_DELAY_MS}
        step={kind === 'progress' ? 'any' : 1}
        name={kind === 'progress' ? 'job-progress' : 'job-delay'}
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={label}
        aria-label={label}
        className="h-8 text-xs"
      />
      <Button type="submit" size="sm" disabled={disabled || !parsed.ok}>
        {cta}
      </Button>
      {!parsed.ok && v.trim() && (
        <span role="alert" className="self-center text-[0.786rem] text-danger">
          {parsed.msg}
        </span>
      )}
    </form>
  );
}

function PriorityAction({
  disabled,
  grouped,
  onSubmit,
}: {
  disabled: boolean;
  grouped: boolean;
  onSubmit: (priority: number, lifo: boolean) => void;
}) {
  const [v, setV] = useState('');
  const [lifo, setLifo] = useState(false);
  const parsed = parseJobActionNumber(v, 'priority', grouped);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && parsed.ok) onSubmit(parsed.value, lifo);
      }}
    >
      <Input
        type="number"
        min={grouped ? 0 : -1_000_000}
        max={grouped ? MAX_GROUP_PRIORITY : 1_000_000}
        step={1}
        name="job-priority"
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={grouped ? `Set group priority (0–${MAX_GROUP_PRIORITY})` : 'Set priority'}
        aria-label="Set priority"
        className="h-8 min-w-28 flex-1 text-xs"
      />
      <div className="flex items-center gap-1.5">
        <Toggle checked={lifo} onChange={setLifo} label="Place first among equal priorities" />
        <span className="text-xs text-muted">LIFO</span>
      </div>
      <Button type="submit" size="sm" disabled={disabled || !parsed.ok}>
        Set
      </Button>
      {grouped && (
        <span className="w-full text-[0.786rem] text-faint">
          Grouped job priority: 0 to {MAX_GROUP_PRIORITY.toLocaleString()}.
        </span>
      )}
      {!parsed.ok && v.trim() && (
        <span role="alert" className="w-full text-[0.786rem] text-danger">
          {parsed.msg}
        </span>
      )}
    </form>
  );
}
