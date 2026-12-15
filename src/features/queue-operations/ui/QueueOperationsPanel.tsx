import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input } from '@/components/ui/form';
import { currentControlConnectionEpoch } from '@/lib/controlConnectionEpoch';
import { useControlActionGuard } from '@/lib/useControlActionGuard';
import { useScopedState } from '@/lib/useScopedState';
import type {
  QueueLimitSnapshot,
  QueueOperationsRepository,
} from '../application/QueueOperationsRepository';
import { bqQueueOperationsRepository } from '../infrastructure/bqQueueOperationsRepository';
import { QueueDeduplicationConsole } from './QueueDeduplicationConsole';
import { QueueGroupConsole } from './QueueGroupConsole';
import { QueueLimitReadback } from './QueueLimitReadback';
import { QueueTelemetryConsole } from './QueueTelemetryConsole';

export type QueueOperationRunner = <T>(
  label: string,
  task: (isCurrent: () => boolean, signal?: AbortSignal) => Promise<T>,
  onSuccess: (value: T) => void,
  mutation?: boolean
) => void;

export function QueueOperationsPanel({
  queue,
  refreshKey = 0,
  repository = bqQueueOperationsRepository,
  onApplied,
}: {
  queue: string;
  refreshKey?: number;
  repository?: QueueOperationsRepository;
  onApplied?: () => void;
}) {
  const actionGuard = useControlActionGuard(`queue-operations:${queue}`);
  const scopeKey = actionGuard.scopeKey;
  const [maxJobs, setMaxJobs] = useState('');
  const [limitsState, setLimitsState] = useState<{
    scopeKey: string;
    snapshot: QueueLimitSnapshot | null;
    loading: boolean;
    error: string;
  } | null>(null);
  const [busy, setBusy] = useScopedState(scopeKey, '');
  const [actionError, setActionError] = useScopedState(scopeKey, '');
  const lock = useRef(false);
  const limitRequest = useRef(0);
  const limitAbort = useRef<AbortController | null>(null);
  const runAbort = useRef<AbortController | null>(null);
  const active = useRef(true);
  const maxJobsRef = useRef(maxJobs);
  useLayoutEffect(() => {
    maxJobsRef.current = maxJobs;
  }, [maxJobs]);
  const limits =
    limitsState?.scopeKey === scopeKey
      ? limitsState
      : { scopeKey, snapshot: null, loading: true, error: '' };

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      limitRequest.current += 1;
      limitAbort.current?.abort();
      limitAbort.current = null;
      runAbort.current?.abort();
      runAbort.current = null;
    };
  }, []);

  useEffect(() => {
    limitRequest.current += 1;
    limitAbort.current?.abort();
    limitAbort.current = null;
    runAbort.current?.abort();
    runAbort.current = null;
    lock.current = false;
  }, [scopeKey]);

  const loadLimits = useCallback(async () => {
    const mine = ++limitRequest.current;
    limitAbort.current?.abort();
    limitAbort.current = null;
    const parsed = optionalMaxJobs(maxJobsRef.current);
    if (parsed === null) {
      setLimitsState((current) => ({
        scopeKey,
        snapshot: current?.scopeKey === scopeKey ? current.snapshot : null,
        loading: false,
        error: 'maxJobs must be a whole number from 0 to 1000000.',
      }));
      return;
    }
    const controller = new AbortController();
    limitAbort.current = controller;
    const connectionEpoch = currentControlConnectionEpoch();
    setLimitsState((current) => ({
      scopeKey,
      snapshot: current?.scopeKey === scopeKey ? current.snapshot : null,
      loading: true,
      error: '',
    }));
    try {
      const next = await repository.limits(queue, parsed, controller.signal);
      if (
        active.current &&
        mine === limitRequest.current &&
        connectionEpoch === currentControlConnectionEpoch()
      ) {
        setLimitsState({ scopeKey, snapshot: next, loading: false, error: '' });
      }
    } catch (error) {
      if (
        active.current &&
        mine === limitRequest.current &&
        connectionEpoch === currentControlConnectionEpoch()
      ) {
        setLimitsState((current) => ({
          scopeKey,
          snapshot: current?.scopeKey === scopeKey ? current.snapshot : null,
          loading: false,
          error: messageOf(error),
        }));
      }
    }
  }, [queue, repository, scopeKey]);

  useEffect(() => {
    void loadLimits();
  }, [loadLimits, refreshKey]);

  const run: QueueOperationRunner = (label, task, onSuccess, mutation = false) => {
    if (lock.current) return;
    const lease = actionGuard.begin(`queue-sdk-command:${queue}`);
    if (!lease) return;
    lock.current = true;
    setBusy(label);
    setActionError('');
    const controller = mutation ? null : new AbortController();
    if (controller) {
      runAbort.current?.abort();
      runAbort.current = controller;
    }
    void task(lease.isCurrent, controller?.signal)
      .then((value) => {
        if (!active.current || !lease.isCurrent()) return;
        onSuccess(value);
        if (mutation) {
          onApplied?.();
          if (!onApplied) void loadLimits();
        }
      })
      .catch((error) => {
        if (active.current && lease.isCurrent()) setActionError(messageOf(error));
      })
      .finally(() => {
        if (controller && runAbort.current === controller) runAbort.current = null;
        const current = lease.finish();
        if (active.current && current) {
          lock.current = false;
          setBusy('');
        }
      });
  };

  return (
    <Card className="mb-6">
      <CardHeader
        title="Queue SDK operations"
        action={busy ? <span className="font-mono text-xs text-accent">{busy}...</span> : undefined}
      />
      <p className="mb-5 max-w-3xl text-xs leading-5 text-faint">
        Live Bunqueue limit, group, deduplication, metric, and event-journal contracts, including
        group pause, pending jobs, and priority counts. Requests are pinned to the server managed by
        this control agent.
      </p>
      <div className="mb-5 flex flex-wrap items-end gap-3 border-b border-line pb-5">
        <div className="w-48">
          <Field label="TTL threshold (maxJobs)" hint="Optional token-consumption threshold">
            <Input
              name="queue-sdk-max-jobs"
              type="number"
              min={0}
              max={1_000_000}
              step={1}
              aria-invalid={optionalMaxJobs(maxJobs) === null}
              value={maxJobs}
              onChange={(event) => setMaxJobs(event.target.value)}
              placeholder="Not set"
            />
          </Field>
        </div>
        <Button size="sm" disabled={limits.loading || Boolean(busy)} onClick={loadLimits}>
          Refresh limits
        </Button>
      </div>
      <QueueLimitReadback
        snapshot={limits.snapshot}
        loading={limits.loading}
        error={limits.error}
      />
      {actionError && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {actionError}
        </p>
      )}
      <div className="mt-6 grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
        <QueueGroupConsole
          key={`${actionGuard.scopeKey}:${queue}:groups`}
          queue={queue}
          repository={repository}
          busy={busy}
          run={run}
        />
        <QueueDeduplicationConsole
          key={`${actionGuard.scopeKey}:${queue}:deduplication`}
          queue={queue}
          repository={repository}
          busy={busy}
          run={run}
        />
        <QueueTelemetryConsole
          key={`${actionGuard.scopeKey}:${queue}:telemetry`}
          queue={queue}
          repository={repository}
          busy={busy}
          run={run}
        />
      </div>
    </Card>
  );
}

function optionalMaxJobs(value: string): number | undefined | null {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 1_000_000 ? parsed : null;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
