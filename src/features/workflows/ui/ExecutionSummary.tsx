import type { WorkflowExecutionDetail } from '@/lib/bqTypes';
import { formatDateTime, formatDuration } from '@/lib/format';
import { awaitedSignal, userStepProgress } from '../domain/stepNames';
import { StepTimeline } from './StepTimeline';
import { Fact } from './WorkflowValue';

export function ExecutionSummary({
  execution,
  onSelect,
}: {
  execution: WorkflowExecutionDetail;
  onSelect: (id: string) => void;
}) {
  const progress = userStepProgress(execution.steps);
  const signal = awaitedSignal(execution);
  const cancelled = execution.state === 'cancelled' || execution.cancelled === true;
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-line pb-5 text-xs sm:grid-cols-3">
        <Fact label="Current node" value={String(execution.currentNodeIndex)} />
        <Fact label="Step progress" value={`${progress.completed}/${progress.total} completed`} />
        <Fact label="Duration" value={formatDuration(execution.updatedAt - execution.createdAt)} />
        <Fact label="Started" value={formatDateTime(execution.createdAt)} />
        <Fact label="Last transition" value={formatDateTime(execution.updatedAt)} />
        <Fact label="Rollback" value={execution.rollbackStatus ?? 'Not started'} />
        {execution.idempotencyKey && (
          <Fact label="Idempotency key" value={execution.idempotencyKey} />
        )}
        {execution.deadlineAt !== undefined && (
          <Fact label="Deadline" value={formatDateTime(execution.deadlineAt)} />
        )}
        {signal && <Fact label="Waiting for signal" value={signal} />}
        {execution.sleepWakeAt !== undefined && (
          <Fact label="Sleep wake" value={formatDateTime(execution.sleepWakeAt)} />
        )}
        {execution.needsRollback && <Fact label="Needs rollback" value="Yes" />}
      </dl>
      {execution.failureReason && (
        <div
          role={cancelled ? undefined : 'alert'}
          className={
            cancelled
              ? 'border-l-2 border-line bg-surface-2 px-3 py-2 text-xs text-muted'
              : 'border-l-2 border-danger bg-danger/[0.06] px-3 py-2 text-xs text-danger'
          }
        >
          <div className="mb-1 font-medium">{cancelled ? 'Cancel reason' : 'Failure'}</div>
          <p className="whitespace-pre-wrap">{execution.failureReason}</p>
        </div>
      )}
      <Relationships execution={execution} onSelect={onSelect} />
      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-faint">
          Step state
        </h3>
        <StepTimeline steps={execution.steps} onSelect={onSelect} />
      </div>
    </div>
  );
}

function Relationships({
  execution,
  onSelect,
}: {
  execution: WorkflowExecutionDetail;
  onSelect: (id: string) => void;
}) {
  if (
    !execution.parentExecutionId &&
    !execution.definitionHash &&
    execution.committedAt === undefined
  )
    return null;
  return (
    <div className="grid gap-3 border-b border-line pb-5 text-xs sm:grid-cols-2">
      {execution.parentExecutionId && (
        <div>
          <div className="text-faint">Parent execution</div>
          <button
            type="button"
            onClick={() => onSelect(execution.parentExecutionId as string)}
            className="mt-1 break-all font-mono text-accent hover:underline"
          >
            {execution.parentExecutionId}
          </button>
        </div>
      )}
      {execution.definitionHash && (
        <Fact label="Definition hash" value={execution.definitionHash} />
      )}
      {execution.committedAt !== undefined && (
        <Fact label="Compensation pivot" value={`Node ${execution.committedAt}`} />
      )}
    </div>
  );
}
