import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/form';
import { confirmAction } from '@/lib/governance';
import type { QueueOperationsRepository } from '../application/QueueOperationsRepository';
import type { QueueOperationRunner } from './QueueOperationsPanel';

export function QueueDeduplicationConsole({
  queue,
  repository,
  busy,
  run,
}: {
  queue: string;
  repository: QueueOperationsRepository;
  busy: string;
  run: QueueOperationRunner;
}) {
  const [id, setId] = useState('');
  const [ownerState, setOwnerState] = useState<{ id: string; value: string | null } | null>(null);
  const [receipt, setReceipt] = useState('');
  const owner = ownerState?.id === id ? ownerState.value : undefined;
  const valid = id.length > 0 && id.length <= 1024;
  const lookup = () => {
    if (!valid) return;
    const queriedId = id;
    run(
      'Looking up deduplication key',
      (_isCurrent, signal) => repository.deduplicationJobId(queue, queriedId, signal),
      (value) => setOwnerState({ id: queriedId, value })
    );
  };
  const remove = () => {
    if (!valid) return;
    const targetId = id;
    if (
      !confirmAction(
        `Remove deduplication key "${targetId}" from queue "${queue}"? The job is not deleted, but a later enqueue may reuse this key.`
      )
    )
      return;
    run(
      'Removing deduplication key',
      () => repository.removeDeduplicationKey(queue, targetId),
      (removed) => {
        setReceipt(removed ? 'Deduplication key removed.' : 'No matching key was active.');
        setOwnerState(null);
      },
      true
    );
  };
  return (
    <section
      aria-labelledby="queue-dedup-title"
      className="border-t border-line pt-4 xl:border-t-0"
    >
      <h3 id="queue-dedup-title" className="text-sm font-semibold text-fg">
        Deduplication registry
      </h3>
      <p className="mt-1 mb-4 text-xs leading-5 text-faint">
        Resolve an official deduplication ID to its current job, or release only the registry key.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !busy) lookup();
        }}
      >
        <Field label="Deduplication ID">
          <Input
            name="queue-sdk-deduplication-id"
            autoComplete="off"
            spellCheck={false}
            maxLength={1024}
            aria-invalid={id.length > 1024}
            value={id}
            onChange={(event) => {
              setId(event.target.value);
              setOwnerState(null);
              setReceipt('');
            }}
          />
        </Field>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={!valid || Boolean(busy)}>
            Find owner
          </Button>
          <Button variant="warning" size="sm" disabled={!valid || Boolean(busy)} onClick={remove}>
            Remove key
          </Button>
        </div>
      </form>
      {owner !== undefined && (
        <p role="status" className="mt-3 break-all text-xs text-muted">
          {owner === null ? 'No active owner.' : `Current job: ${owner}`}
        </p>
      )}
      {receipt && (
        <p role="status" className="mt-3 text-xs text-success">
          {receipt}
        </p>
      )}
    </section>
  );
}
