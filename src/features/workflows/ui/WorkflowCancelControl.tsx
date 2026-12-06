import { useState } from 'react';
import { toast } from '@/components/dashboard/stores/toastStore';
import { confirmAction } from '@/lib/governance';
import type { WorkflowControlRepository } from '../application/WorkflowControlRepository';
import { useWorkflowCommand } from './useWorkflowCommand';

export function WorkflowStartOptionsFields({
  idempotencyKey,
  executionId,
  timeoutMs,
  onIdempotencyKey,
  onExecutionId,
  onTimeoutMs,
}: {
  idempotencyKey: string;
  executionId: string;
  timeoutMs: string;
  onIdempotencyKey: (value: string) => void;
  onExecutionId: (value: string) => void;
  onTimeoutMs: (value: string) => void;
}) {
  return (
    <details className="sm:col-span-2">
      <summary className="cursor-pointer font-mono text-[0.786rem] text-faint hover:text-muted">
        Start options (idempotency key, custom execution ID, timeout)
      </summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <input
          aria-label="Idempotency key"
          value={idempotencyKey}
          onChange={(event) => onIdempotencyKey(event.target.value)}
          placeholder="idempotencyKey (optional)"
          maxLength={256}
          className="h-8 rounded border border-line bg-surface-2 px-2.5 font-mono text-xs text-fg"
        />
        <input
          aria-label="Custom execution ID"
          value={executionId}
          onChange={(event) => onExecutionId(event.target.value)}
          placeholder="executionId (optional)"
          maxLength={128}
          className="h-8 rounded border border-line bg-surface-2 px-2.5 font-mono text-xs text-fg"
        />
        <input
          aria-label="Execution timeout ms"
          type="number"
          min="1"
          value={timeoutMs}
          onChange={(event) => onTimeoutMs(event.target.value)}
          placeholder="timeoutMs (optional)"
          className="h-8 rounded border border-line bg-surface-2 px-2.5 font-mono text-xs text-fg"
        />
      </div>
    </details>
  );
}

export function WorkflowRuntimeBadge({
  ready,
  configured,
  unavailable,
}: {
  ready: boolean;
  configured: boolean;
  unavailable: boolean;
}) {
  const label = ready
    ? 'Handlers loaded'
    : unavailable
      ? 'Status unavailable'
      : configured
        ? 'Unavailable'
        : 'Not configured';
  return (
    <span
      className={
        ready
          ? 'rounded-full bg-success/10 px-2 py-1 text-[0.786rem] text-success'
          : 'rounded-full bg-warning/10 px-2 py-1 text-[0.786rem] text-warning'
      }
    >
      {label}
    </span>
  );
}

export function WorkflowCancelControl({
  repository,
  executionId,
  onApplied,
}: {
  repository: WorkflowControlRepository;
  executionId: string;
  onApplied?: () => void | Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [compensate, setCompensate] = useState(true);
  const command = useWorkflowCommand({
    operationGroup: 'cancel',
    scopeKey: `${executionId}:${compensate}`,
    onApplied,
    onSucceeded: () => toast.success('Workflow cancellation requested', executionId),
  });
  if (!repository.cancel) return null;
  const cancelFn = repository.cancel;

  return (
    <div className="border-t border-line bg-surface-2/30 px-4 py-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-44 flex-1 text-xs text-faint">
          Cancel reason (optional)
          <input
            aria-label="Workflow cancel reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="operator requested cancellation"
            maxLength={512}
            className="mt-1 block h-8 w-full rounded border border-line bg-surface px-2.5 font-mono text-xs text-fg"
          />
        </label>
        <label className="flex h-8 items-center gap-1.5 text-xs text-muted">
          <input
            type="checkbox"
            checked={compensate}
            onChange={(event) => setCompensate(event.target.checked)}
          />
          Run saga compensation
        </label>
        <button
          type="button"
          disabled={Boolean(command.busy)}
          onClick={() => {
            if (
              confirmAction(
                `Cancel live execution ${executionId}?${compensate ? ' Pre-pivot completed steps will be compensated.' : ' Compensation will be skipped.'}`
              )
            ) {
              const trimmed = reason.trim();
              void command.run('cancel', () =>
                cancelFn(executionId, {
                  ...(trimmed ? { reason: trimmed } : {}),
                  compensate,
                })
              );
            }
          }}
          className="h-8 rounded border border-danger/45 bg-danger/10 px-3 font-mono text-xs font-medium text-danger hover:bg-danger/20 disabled:opacity-40"
        >
          {command.busy ? 'Cancelling…' : 'Cancel execution'}
        </button>
      </div>
      {command.error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {command.error}
        </p>
      )}
    </div>
  );
}
