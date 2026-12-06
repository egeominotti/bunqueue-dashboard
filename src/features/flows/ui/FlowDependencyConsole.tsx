import { memo, useState } from 'react';
import { flowOperationError } from '@/lib/flowOperationPolicy';
import { confirmAction } from '@/lib/governance';
import type {
  FlowInspectOperation,
  FlowMutationOperation,
  FlowTarget,
} from '../application/FlowOperationsRepository';
import {
  bqFlowOperationsRepository,
  type FlowDependenciesOptions,
  type FlowOperationsRepositoryWithDeps,
} from '../infrastructure/bqFlowOperationsRepository';
import { FlowJson } from './FlowJson';
import { FlowTargetFields } from './FlowTargetFields';
import { flowRequestKey, useLatestFlowRequest } from './useLatestFlowRequest';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

const INSPECTIONS: FlowInspectOperation[] = [
  'getChildrenValues',
  'getDependencies',
  'getDependenciesCount',
  'getFailedChildrenValues',
  'getIgnoredChildrenFailures',
];
const MUTATIONS: Array<{ id: FlowMutationOperation; label: string; dangerous?: boolean }> = [
  { id: 'removeChildDependency', label: 'Release dependency', dangerous: true },
  { id: 'removeUnprocessedChildren', label: 'Remove unprocessed children', dangerous: true },
  { id: 'retry', label: 'Retry job' },
  { id: 'promote', label: 'Promote delayed job' },
  { id: 'remove', label: 'Remove job', dangerous: true },
];

function parseNonNegInt(raw: string, label: string, max: number): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!/^\d+$/.test(trimmed)) throw new Error(`${label} must be a non-negative integer.`);
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value > max) {
    throw new Error(`${label} must be at most ${max}.`);
  }
  return value;
}

export const FlowDependencyConsole = memo(function FlowDependencyConsole({
  repository = bqFlowOperationsRepository,
  initialTarget = { id: '', queueName: '' },
  target: controlledTarget,
  onTargetChange,
  showTarget = true,
}: {
  repository?: FlowOperationsRepositoryWithDeps;
  initialTarget?: FlowTarget;
  target?: FlowTarget;
  onTargetChange?: (target: FlowTarget) => void;
  showTarget?: boolean;
}) {
  const [localTarget, setLocalTarget] = useState<FlowTarget>(initialTarget);
  const [processedCursor, setProcessedCursor] = useState('');
  const [processedCount, setProcessedCount] = useState('');
  const [unprocessedCursor, setUnprocessedCursor] = useState('');
  const [unprocessedCount, setUnprocessedCount] = useState('');
  const target = controlledTarget ?? localTarget;
  const setTarget = onTargetChange ?? setLocalTarget;
  const request = useLatestFlowRequest<unknown>(
    flowRequestKey(
      target.id,
      target.queueName,
      processedCursor,
      processedCount,
      unprocessedCursor,
      unprocessedCount
    ),
    'dependency-console'
  );
  const busy = request.busy;
  const valid = Boolean(target.id.trim() && target.queueName.trim());
  const inspect = (operation: FlowInspectOperation) => {
    const pinnedTarget = cleanTarget(target);
    let depOptions: FlowDependenciesOptions | undefined;
    if (operation === 'getDependencies') {
      try {
        const pCursor = parseNonNegInt(
          processedCursor,
          'Processed cursor',
          Number.MAX_SAFE_INTEGER
        );
        const pCount = parseNonNegInt(processedCount, 'Processed count', 1000);
        const uCursor = parseNonNegInt(
          unprocessedCursor,
          'Unprocessed cursor',
          Number.MAX_SAFE_INTEGER
        );
        const uCount = parseNonNegInt(unprocessedCount, 'Unprocessed count', 1000);
        const processed =
          pCursor !== undefined || pCount !== undefined
            ? {
                ...(pCursor !== undefined ? { cursor: pCursor } : {}),
                ...(pCount !== undefined ? { count: pCount } : {}),
              }
            : undefined;
        const unprocessed =
          uCursor !== undefined || uCount !== undefined
            ? {
                ...(uCursor !== undefined ? { cursor: uCursor } : {}),
                ...(uCount !== undefined ? { count: uCount } : {}),
              }
            : undefined;
        if (processed || unprocessed) {
          depOptions = {
            ...(processed ? { processed } : {}),
            ...(unprocessed ? { unprocessed } : {}),
          };
        }
      } catch (err) {
        return request.reject(err instanceof Error ? err.message : String(err));
      }
    }
    void request.run(operation, (signal) =>
      depOptions
        ? repository.inspect(pinnedTarget, operation, signal, depOptions)
        : repository.inspect(pinnedTarget, operation, signal)
    );
  };
  const mutate = (operation: FlowMutationOperation) => {
    const error = flowOperationError(operation);
    if (error) return request.reject(error);
    const pinnedTarget = cleanTarget(target);
    if (
      !confirmAction(
        `${operation} on ${pinnedTarget.id} in ${pinnedTarget.queueName}? This changes durable queue state and has no compare-and-swap precondition.`
      )
    )
      return;
    void request.run(operation, () => repository.mutate(pinnedTarget, operation), {
      exclusive: true,
    });
  };
  const pageFields = [
    { label: 'Processed cursor', value: processedCursor, set: setProcessedCursor, max: undefined },
    { label: 'Processed count', value: processedCount, set: setProcessedCount, max: 1000 },
    {
      label: 'Unprocessed cursor',
      value: unprocessedCursor,
      set: setUnprocessedCursor,
      max: undefined,
    },
    { label: 'Unprocessed count', value: unprocessedCount, set: setUnprocessedCount, max: 1000 },
  ];
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(360px,0.8fr)_minmax(0,1.2fr)]">
      <section className="rounded-lg border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold text-fg">Dependency control</h2>
        <p className="mt-1 text-xs text-faint">
          Run the official Flow Job dependency methods against the managed server TCP endpoint.
        </p>
        {showTarget && (
          <div className="mt-4">
            <FlowTargetFields target={target} onChange={setTarget} />
          </div>
        )}
        <p className="mt-3 text-xs text-muted">
          Payload replacement, retry and removal are unavailable because they can damage flow
          dependencies or restart active work.
        </p>
        <h3 className="mt-5 mb-2 text-[0.714rem] font-semibold uppercase tracking-wider text-faint">
          Inspect
        </h3>
        <div className="flex flex-wrap gap-2">
          {INSPECTIONS.map((operation) => (
            <button
              key={operation}
              type="button"
              disabled={!valid || Boolean(busy)}
              onClick={() => inspect(operation)}
              className={`rounded-md border border-line px-2.5 py-1.5 font-mono text-[0.786rem] text-muted disabled:opacity-40 ${FOCUS_RING}`}
            >
              {operation}
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {pageFields.map((field) => (
            <label key={field.label} className="text-[0.786rem] text-faint">
              {field.label}
              <input
                aria-label={field.label}
                type="number"
                min={0}
                max={field.max}
                placeholder="optional"
                value={field.value}
                onChange={(event) => field.set(event.target.value)}
                className={`mt-1 block h-8 w-full rounded-md border border-line bg-surface-2 px-2 font-mono text-xs text-fg ${FOCUS_RING}`}
              />
            </label>
          ))}
        </div>
        <h3 className="mt-5 mb-2 text-[0.714rem] font-semibold uppercase tracking-wider text-faint">
          Mutate
        </h3>
        <div className="flex flex-wrap gap-2">
          {MUTATIONS.map((action) => (
            <button
              key={action.id}
              type="button"
              disabled={!valid || Boolean(busy) || Boolean(flowOperationError(action.id))}
              title={flowOperationError(action.id) ?? undefined}
              onClick={() => mutate(action.id)}
              className={
                action.dangerous
                  ? `rounded-md border border-danger/40 px-2.5 py-1.5 text-xs text-danger disabled:opacity-40 ${FOCUS_RING}`
                  : `rounded-md border border-line px-2.5 py-1.5 text-xs text-muted disabled:opacity-40 ${FOCUS_RING}`
              }
            >
              {action.label}
            </button>
          ))}
        </div>
      </section>
      <section className="rounded-lg border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold text-fg">Operation result</h2>
        <p className="mt-1 mb-4 text-xs text-faint">
          {busy ? `Running ${busy}…` : 'The last authoritative broker response appears here.'}
        </p>
        {request.error && (
          <p role="alert" className="mb-3 text-sm text-danger">
            {request.error}
          </p>
        )}
        {request.result !== undefined ? (
          <FlowJson value={request.result} />
        ) : (
          <p className="text-sm text-muted">Choose an inspection or mutation.</p>
        )}
      </section>
    </div>
  );
});

const cleanTarget = (target: FlowTarget): FlowTarget => ({
  id: target.id.trim(),
  queueName: target.queueName.trim(),
});
