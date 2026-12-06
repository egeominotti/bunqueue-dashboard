import { memo, useCallback, useMemo, useState } from 'react';
import { ErrorState, OfflineBanner } from '@/components/ui/feedback';
import { confirmAction } from '@/lib/governance';
import { usePolledData } from '@/lib/usePolledData';
import type { WorkflowControlRepository } from '../application/WorkflowControlRepository';
import { bqWorkflowControlRepository } from '../infrastructure/bqWorkflowControlRepository';
import { useWorkflowCommand } from './useWorkflowCommand';
import { useWorkflowInitialization } from './useWorkflowInitialization';
import { WorkflowRuntimeBadge, WorkflowStartOptionsFields } from './WorkflowCancelControl';
import { JsonBlock } from './WorkflowValue';

export const WorkflowRuntimePanel = memo(function WorkflowRuntimePanel({
  repository = bqWorkflowControlRepository,
  onApplied,
}: {
  repository?: WorkflowControlRepository;
  onApplied?: () => void | Promise<void>;
}) {
  const [workflowName, setWorkflowName] = useState('');
  const [input, setInput] = useState('{}');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [executionId, setExecutionId] = useState('');
  const [timeoutMs, setTimeoutMs] = useState('');
  const [validationError, setValidationError] = useState('');
  const startScope = useMemo(
    () =>
      Symbol(
        `workflow-runtime:${workflowName.length}:${input.length}:${idempotencyKey.length}:${executionId.length}:${timeoutMs.length}`
      ),
    [executionId, idempotencyKey, input, timeoutMs, workflowName]
  );
  const status = usePolledData((signal) => repository.status(signal), [repository], {
    intervalMs: 5000,
  });
  const refreshAll = useCallback(async () => {
    await Promise.all([status.refetch(), onApplied?.()]);
  }, [onApplied, status]);
  const startCommand = useWorkflowCommand({
    operationGroup: 'runtime',
    scopeKey: startScope,
    onApplied: refreshAll,
  });
  const runtimeCommand = useWorkflowCommand({
    operationGroup: 'runtime',
    scopeKey: repository,
    onApplied: refreshAll,
  });
  const initialization = useWorkflowInitialization(repository, status);
  const ready = status.data?.ready === true;
  const busy = startCommand.busy || runtimeCommand.busy;
  const result = startCommand.result !== undefined ? startCommand.result : runtimeCommand.result;

  const start = () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch {
      setValidationError('Workflow input must be valid JSON.');
      return;
    }
    const rawTimeout = timeoutMs.trim();
    const parsedTimeout = rawTimeout ? Number(rawTimeout) : undefined;
    if (
      parsedTimeout !== undefined &&
      (!Number.isSafeInteger(parsedTimeout) || parsedTimeout < 1)
    ) {
      setValidationError('Timeout ms must be a positive integer.');
      return;
    }
    const opts = {
      ...(idempotencyKey.trim() ? { idempotencyKey: idempotencyKey.trim() } : {}),
      ...(executionId.trim() ? { executionId: executionId.trim() } : {}),
      ...(parsedTimeout !== undefined ? { timeoutMs: parsedTimeout } : {}),
    };
    const hasOpts = Object.keys(opts).length > 0;
    setValidationError('');
    runtimeCommand.clearResult();
    runtimeCommand.clearError();
    void startCommand.run('start', () =>
      hasOpts
        ? repository.start(workflowName.trim(), parsed, opts)
        : repository.start(workflowName.trim(), parsed)
    );
  };

  return (
    <section className="mb-5 overflow-hidden rounded-lg border border-line bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-fg">Workflow runtime</h2>
          <p className="mt-0.5 text-xs text-faint">
            Registered application handlers stay in the agent-side runtime; commands never edit
            SQLite directly.
          </p>
        </div>
        <WorkflowRuntimeBadge
          ready={ready}
          configured={status.data?.configured === true}
          unavailable={Boolean(status.error && !status.data)}
        />
      </header>
      {status.data?.configured && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 border-b border-line px-4 py-2 text-[0.786rem] text-faint">
          <span>
            Module{' '}
            <strong className="font-mono font-medium text-muted">
              {status.data.moduleName ?? '—'}
            </strong>
          </span>
          <span>
            Queue{' '}
            <strong className="font-mono font-medium text-muted">
              {status.data.queueName ?? '—'}
            </strong>
          </span>
          <span>
            Concurrency{' '}
            <strong className="font-mono font-medium text-muted">
              {status.data.concurrency ?? '—'}
            </strong>
          </span>
          <span>
            Backend{' '}
            <strong className="font-mono font-medium text-muted">
              {status.data.backend === 'postgres'
                ? `postgres (${status.data.postgresNamespace ?? 'default'})`
                : 'sqlite'}
            </strong>
          </span>
        </div>
      )}
      {status.error && status.data && (
        <OfflineBanner
          message="Runtime status refresh failed; showing the last snapshot."
          onRetry={status.refetch}
        />
      )}
      {status.error && !status.data && (
        <div className="p-4">
          <ErrorState error={status.error} onRetry={status.refetch} />
        </div>
      )}
      <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-faint">
            Registered workflow
            <input
              aria-label="Registered workflow"
              list="workflow-runtime-names"
              value={workflowName}
              onChange={(event) => setWorkflowName(event.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-fg"
            />
            <datalist id="workflow-runtime-names">
              {status.data?.workflowNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label className="text-xs text-faint">
            Input JSON
            <textarea
              aria-label="Workflow input JSON"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                if (validationError) setValidationError('');
              }}
              className="mt-1 min-h-20 w-full resize-y rounded-lg border border-line bg-surface-2 p-2 font-mono text-xs text-fg"
            />
          </label>
          <WorkflowStartOptionsFields
            idempotencyKey={idempotencyKey}
            executionId={executionId}
            timeoutMs={timeoutMs}
            onIdempotencyKey={setIdempotencyKey}
            onExecutionId={setExecutionId}
            onTimeoutMs={setTimeoutMs}
          />
        </div>
        <div className="flex flex-wrap content-start gap-2 lg:w-48 lg:flex-col">
          <button
            type="button"
            disabled={!ready || !workflowName.trim() || Boolean(busy)}
            onClick={start}
            className="rounded-md bg-accent px-3 py-2 text-xs font-medium text-accent-fg disabled:opacity-40"
          >
            {startCommand.busy === 'start' ? 'Starting…' : 'Start execution'}
          </button>
          <button
            type="button"
            disabled={!ready || Boolean(busy)}
            onClick={() => {
              if (
                confirmAction(
                  'Recover every orphaned workflow using the registered idempotent handlers?'
                )
              ) {
                setValidationError('');
                startCommand.clearResult();
                startCommand.clearError();
                void runtimeCommand.run('recover', () => repository.recover());
              }
            }}
            className="rounded-md border border-line px-3 py-2 text-xs text-muted disabled:opacity-40"
          >
            Recover orphaned
          </button>
          <button
            type="button"
            disabled={!status.data?.configured || Boolean(busy) || Boolean(initialization.busy)}
            onClick={() => {
              setValidationError('');
              startCommand.clearResult();
              startCommand.clearError();
              void runtimeCommand.run('reload', () => repository.reload());
            }}
            className="rounded-md border border-line px-3 py-2 text-xs text-muted disabled:opacity-40"
          >
            Reload definitions
          </button>
          {repository.health && (
            <button
              type="button"
              disabled={!ready || Boolean(busy)}
              onClick={() => {
                setValidationError('');
                startCommand.clearResult();
                startCommand.clearError();
                const healthFn = repository.health;
                if (healthFn) void runtimeCommand.run('health', () => healthFn());
              }}
              className="rounded-md border border-line px-3 py-2 text-xs text-muted disabled:opacity-40"
            >
              Engine health
            </button>
          )}
        </div>
      </div>
      {!status.loading && !status.error && !status.data?.configured && (
        <p className="border-t border-line px-4 py-3 text-xs text-warning">
          Set <code>BUNQUEUE_WORKFLOW_MODULE</code> to an absolute module path in Server → Extra
          environment, then start the managed server.
        </p>
      )}
      {status.data?.error && (
        <p role="alert" className="border-t border-line px-4 py-3 text-xs text-danger">
          {status.data.error}
        </p>
      )}
      {initialization.error && !ready && (
        <p role="alert" className="border-t border-line px-4 py-3 text-xs text-danger">
          {initialization.error}
        </p>
      )}
      {validationError && (
        <p role="alert" className="border-t border-line px-4 py-3 text-xs text-danger">
          {validationError}
        </p>
      )}
      {startCommand.error && (
        <p role="alert" className="border-t border-line px-4 py-3 text-xs text-danger">
          {startCommand.error}
        </p>
      )}
      {runtimeCommand.error && (
        <p role="alert" className="border-t border-line px-4 py-3 text-xs text-danger">
          {runtimeCommand.error}
        </p>
      )}
      {result !== undefined && (
        <div className="border-t border-line p-4">
          <JsonBlock value={result} />
        </div>
      )}
    </section>
  );
});
