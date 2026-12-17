import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import type {
  QueueGroupSnapshot,
  QueueOperationsRepository,
} from '../application/QueueOperationsRepository';
import { QueueGroupBrowser } from './QueueGroupBrowser';
import { QueueGroupInputs } from './QueueGroupInputs';
import {
  DEFAULT_GROUP_INPUTS,
  type GroupInputs,
  groupValidationErrors,
  parseGroupInputs,
} from './queueGroupModel';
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
  const [inputs, setInputs] = useState<GroupInputs>(DEFAULT_GROUP_INPUTS);
  const groupId = inputs.groupId;
  // The readback is tagged with the group it was read for: a stale (or late)
  // snapshot of another group must never drive this group's Pause/Resume state.
  const [readback, setReadback] = useState<{
    groupId: string;
    snapshot: QueueGroupSnapshot;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const [groupsVersion, setGroupsVersion] = useState(0);

  const parsed = parseGroupInputs(inputs);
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
        setGroupsVersion((version) => version + 1);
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

  const readGroup = (targetId: string) => {
    if (!parsed.readValid) return;
    run(
      'Reading group',
      (_isCurrent, signal) => readGroupSnapshot(targetId, signal),
      (value) => {
        setReadback({ groupId: targetId, snapshot: value });
        setNotice('');
      }
    );
  };
  const changeGroupId = (next: string) => {
    setInputs((current) => ({ ...current, groupId: next }));
    setReadback(null);
    setNotice('');
  };
  const inspect = (targetId: string) => {
    changeGroupId(targetId);
    if (parsed.readValid) readGroup(targetId);
    else setNotice('Fix the group read parameters to inspect this group.');
  };
  const setRate = () => {
    if (!id || parsed.rateMaxValue === null || parsed.durationValue === null) return;
    mutateAndRead('Setting group rate limit', id, () =>
      repository.setGroupRateLimit(queue, id, parsed.rateMaxValue!, parsed.durationValue!)
    );
  };
  const setConcurrencyLimit = () => {
    if (!id || parsed.concurrencyValue === null || parsed.concurrencyTtlValue === null) return;
    mutateAndRead('Setting group concurrency', id, () =>
      repository.setGroupConcurrency(
        queue,
        id,
        parsed.concurrencyValue!,
        parsed.concurrencyTtlValue ?? undefined
      )
    );
  };
  const setPaused = (paused: boolean) => {
    if (!id) return;
    mutateAndRead(paused ? 'Pausing group' : 'Resuming group', id, () =>
      paused ? repository.pauseGroup(queue, id) : repository.resumeGroup(queue, id)
    );
  };

  return (
    <section className="xl:col-span-2" aria-labelledby="queue-groups-title">
      <h3 id="queue-groups-title" className="mb-3 text-sm font-medium text-fg">
        Groups
      </h3>
      <QueueGroupBrowser
        queue={queue}
        repository={repository}
        busy={busy}
        run={run}
        selectedGroupId={groupId}
        onInspect={inspect}
        refreshToken={groupsVersion}
      />
      <QueueGroupInputs
        inputs={inputs}
        parsed={parsed}
        onGroupIdChange={changeGroupId}
        onChange={(key, value) => setInputs((current) => ({ ...current, [key]: value }))}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={Boolean(busy) || !parsed.readValid}
          onClick={() => id && readGroup(id)}
        >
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
          disabled={Boolean(busy) || !id || !parsed.concurrencyValid}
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
