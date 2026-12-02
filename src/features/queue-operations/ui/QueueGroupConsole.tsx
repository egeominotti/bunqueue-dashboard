import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/form';
import type {
  QueueGroupSnapshot,
  QueueOperationsRepository,
} from '../application/QueueOperationsRepository';
import { groupValidationErrors, MAX_GROUP_LIMIT, parseGroupInputs } from './queueGroupModel';
import { QueueGroupReadback } from './QueueGroupReadback';
import type { QueueOperationRunner } from './QueueOperationsPanel';

type GroupMutationOutcome =
  | { kind: 'stale' }
  | { kind: 'ok'; groupId: string; snapshot: QueueGroupSnapshot }
  | { kind: 'readback-failed'; groupId: string; error: string };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function QueueGroupConsole({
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
  const [groupId, setGroupId] = useState('default');
  const [maxJobs, setMaxJobs] = useState('');
  const [maxCount, setMaxCount] = useState('100');
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('24');
  const [rateMax, setRateMax] = useState('100');
  const [duration, setDuration] = useState('60000');
  const [concurrency, setConcurrency] = useState('1');
  // The readback is tagged with the group it was read for: a stale (or late)
  // snapshot of another group must never drive this group's Pause/Resume state.
  const [readback, setReadback] = useState<{
    groupId: string;
    snapshot: QueueGroupSnapshot;
  } | null>(null);
  const [notice, setNotice] = useState('');

  const parsed = parseGroupInputs({
    groupId,
    maxJobs,
    maxCount,
    start,
    end,
    rateMax,
    duration,
    concurrency,
  });
  const { id } = parsed;
  const validationErrors = groupValidationErrors(parsed);
  const snapshot = readback?.groupId === groupId ? readback.snapshot : null;

  const readGroupSnapshot = (targetId: string, signal?: AbortSignal) =>
    repository.group(
      queue,
      targetId,
      parsed.thresholdValue ?? undefined,
      parsed.maxCountValue ?? undefined,
      parsed.pageRange?.start,
      parsed.pageRange?.end,
      signal
    );

  const mutateAndRead = (label: string, targetId: string, mutate: () => Promise<unknown>) =>
    run(
      label,
      async (isCurrent): Promise<GroupMutationOutcome> => {
        await mutate();
        if (!isCurrent()) return { kind: 'stale' };
        if (!parsed.readValid) {
          return {
            kind: 'readback-failed',
            groupId: targetId,
            error: 'Fix the group read parameters to refresh the snapshot.',
          };
        }
        try {
          return { kind: 'ok', groupId: targetId, snapshot: await readGroupSnapshot(targetId) };
        } catch (caught) {
          return { kind: 'readback-failed', groupId: targetId, error: messageOf(caught) };
        }
      },
      (outcome) => {
        if (outcome.kind === 'stale') return;
        if (outcome.kind === 'ok') {
          setReadback({ groupId: outcome.groupId, snapshot: outcome.snapshot });
          setNotice('');
        } else {
          setReadback(null);
          setNotice(`Group updated; readback failed: ${outcome.error}`);
        }
      },
      true
    );

  const read = () => {
    if (!id || !parsed.readValid) return;
    run(
      'Reading group',
      (_isCurrent, signal) => readGroupSnapshot(id, signal),
      (value) => {
        setReadback({ groupId: id, snapshot: value });
        setNotice('');
      }
    );
  };
  const setRate = () => {
    if (!id || parsed.rateMaxValue === null || parsed.durationValue === null) return;
    mutateAndRead('Setting group rate limit', id, () =>
      repository.setGroupRateLimit(queue, id, parsed.rateMaxValue!, parsed.durationValue!)
    );
  };
  const setConcurrencyLimit = () => {
    if (!id || parsed.concurrencyValue === null) return;
    mutateAndRead('Setting group concurrency', id, () =>
      repository.setGroupConcurrency(queue, id, parsed.concurrencyValue!)
    );
  };
  const setPaused = (paused: boolean) => {
    if (!id) return;
    mutateAndRead(paused ? 'Pausing group' : 'Resuming group', id, () =>
      paused ? repository.pauseGroup(queue, id) : repository.resumeGroup(queue, id)
    );
  };

  const fields = [
    {
      label: 'TTL maxJobs',
      hint: 'Optional',
      min: 0,
      max: MAX_GROUP_LIMIT,
      invalid: parsed.thresholdValue === null,
      value: maxJobs,
      set: setMaxJobs,
    },
    {
      label: 'Groups maxCount',
      min: 1,
      max: MAX_GROUP_LIMIT,
      invalid: parsed.maxCountValue === null,
      value: maxCount,
      set: setMaxCount,
    },
    {
      label: 'Jobs start',
      min: 0,
      max: MAX_GROUP_LIMIT,
      invalid: !parsed.pageRange,
      value: start,
      set: setStart,
    },
    {
      label: 'Jobs end',
      hint: 'Inclusive; max 100',
      min: 0,
      max: MAX_GROUP_LIMIT,
      invalid: !parsed.pageRange,
      value: end,
      set: setEnd,
    },
    {
      label: 'Rate max',
      min: 1,
      invalid: parsed.rateMaxValue === null,
      value: rateMax,
      set: setRateMax,
    },
    {
      label: 'Duration (ms)',
      min: 1,
      invalid: parsed.durationValue === null,
      value: duration,
      set: setDuration,
    },
    {
      label: 'Concurrency',
      min: 1,
      invalid: parsed.concurrencyValue === null,
      value: concurrency,
      set: setConcurrency,
    },
  ];

  return (
    <section className="xl:col-span-2" aria-labelledby="queue-groups-title">
      <h3 id="queue-groups-title" className="mb-3 text-sm font-medium text-fg">
        Groups
      </h3>
      <div className="grid gap-3 sm:grid-cols-4 xl:grid-cols-8">
        <Field label="Group ID">
          <Input
            value={groupId}
            maxLength={256}
            aria-invalid={!id}
            onChange={(event) => {
              setGroupId(event.target.value);
              setReadback(null);
              setNotice('');
            }}
          />
        </Field>
        {fields.map((field) => (
          <Field key={field.label} label={field.label} hint={field.hint}>
            <Input
              type="number"
              min={field.min}
              max={field.max}
              step={1}
              aria-invalid={field.invalid}
              value={field.value}
              onChange={(event) => field.set(event.target.value)}
            />
          </Field>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" disabled={Boolean(busy) || !parsed.readValid} onClick={read}>
          Read group
        </Button>
        <Button size="sm" disabled={Boolean(busy) || !id || !parsed.rateValid} onClick={setRate}>
          Set rate limit
        </Button>
        <Button
          size="sm"
          disabled={Boolean(busy) || !id}
          onClick={() =>
            id &&
            mutateAndRead('Clearing group rate limit', id, () =>
              repository.removeGroupRateLimit(queue, id)
            )
          }
        >
          Clear rate limit
        </Button>
        <Button
          size="sm"
          disabled={Boolean(busy) || !id || parsed.concurrencyValue === null}
          onClick={setConcurrencyLimit}
        >
          Set concurrency
        </Button>
        <Button
          size="sm"
          disabled={Boolean(busy) || !id || snapshot?.paused === true}
          onClick={() => setPaused(true)}
        >
          Pause group
        </Button>
        <Button
          size="sm"
          disabled={Boolean(busy) || !id || snapshot?.paused === false}
          onClick={() => setPaused(false)}
        >
          Resume group
        </Button>
        <Button
          size="sm"
          disabled={Boolean(busy) || !id}
          onClick={() =>
            id &&
            mutateAndRead('Clearing group concurrency', id, () =>
              repository.removeGroupConcurrency(queue, id)
            )
          }
        >
          Clear concurrency
        </Button>
      </div>
      {validationErrors.map((error) => (
        <p key={error} role="alert" className="mt-3 text-xs text-danger">
          {error}
        </p>
      ))}
      {notice && (
        <p role="alert" className="mt-3 text-xs text-warning">
          {notice}
        </p>
      )}
      {snapshot && <QueueGroupReadback snapshot={snapshot} />}
    </section>
  );
}
