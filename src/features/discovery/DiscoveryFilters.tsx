import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Card } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/form';
import type { DiscoveryQuery } from './model';

const STATES = [
  '',
  'waiting',
  'active',
  'delayed',
  'prioritized',
  'paused',
  'waiting-children',
  'completed',
  'failed',
  'dlq',
];
const DEBOUNCE_MS = 250;
const MIN_DATE_INPUT_MS = Date.UTC(0, 0, 1);
const MAX_DATE_INPUT_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

type Draft<T> = { base: T; value: string };

function dateInput(value?: number): string {
  if (
    value === undefined ||
    !Number.isFinite(value) ||
    value < MIN_DATE_INPUT_MS ||
    value > MAX_DATE_INPUT_MS
  ) {
    return '';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 16);
}

function parsePriorityDraft(raw: string, fallback?: number): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function DiscoveryFilters({
  query,
  onChange,
  failures = false,
}: {
  query: DiscoveryQuery;
  onChange: (query: DiscoveryQuery) => void;
  failures?: boolean;
}) {
  const profiles = useConnectionStore((state) => state.profiles);
  const [textState, setTextState] = useState<Draft<string | undefined>>({
    base: query.text,
    value: query.text ?? '',
  });
  const [queueState, setQueueState] = useState<Draft<string | undefined>>({
    base: query.queue,
    value: query.queue ?? '',
  });
  const [prioState, setPrioState] = useState<Draft<number | undefined>>({
    base: query.minPriority,
    value: query.minPriority === undefined ? '' : String(query.minPriority),
  });
  if (!Object.is(textState.base, query.text)) {
    setTextState({ base: query.text, value: query.text ?? '' });
  }
  if (!Object.is(queueState.base, query.queue)) {
    setQueueState({ base: query.queue, value: query.queue ?? '' });
  }
  if (!Object.is(prioState.base, query.minPriority)) {
    setPrioState({
      base: query.minPriority,
      value: query.minPriority === undefined ? '' : String(query.minPriority),
    });
  }
  const textDraft = Object.is(textState.base, query.text) ? textState.value : (query.text ?? '');
  const queueDraft = Object.is(queueState.base, query.queue)
    ? queueState.value
    : (query.queue ?? '');
  const prioDraft = Object.is(prioState.base, query.minPriority)
    ? prioState.value
    : query.minPriority === undefined
      ? ''
      : String(query.minPriority);

  const draftsRef = useRef({ text: textDraft, queue: queueDraft, prio: prioDraft });
  const queryRef = useRef(query);
  const onChangeRef = useRef(onChange);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => {
    draftsRef.current = { text: textDraft, queue: queueDraft, prio: prioDraft };
    queryRef.current = query;
    onChangeRef.current = onChange;
  });

  // Only unmount drops a pending debounce. A committed query (another field's
  // blur, a saved view) must not cancel it: the timer flushes the latest drafts
  // through the refs above, so the value still shown in the field gets applied.
  useEffect(
    () => () => {
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    },
    []
  );

  const flush = (extra?: Partial<DiscoveryQuery>) => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    const base = queryRef.current;
    const { text, queue, prio } = draftsRef.current;
    const next: DiscoveryQuery = {
      ...base,
      text: text.trim() || undefined,
      queue: queue.trim() || undefined,
      minPriority: parsePriorityDraft(prio, base.minPriority),
      ...extra,
    };
    if (next.state && next.state !== 'failed' && next.state !== 'dlq') {
      next.includeDlq = undefined;
    }
    if (
      !extra &&
      next.text === base.text &&
      next.queue === base.queue &&
      next.minPriority === base.minPriority
    ) {
      return;
    }
    onChangeRef.current(next);
  };

  const scheduleFlush = () => {
    if (timerRef.current !== undefined) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = undefined;
      flush();
    }, DEBOUNCE_MS);
  };

  const update = (patch: Partial<DiscoveryQuery>) => flush(patch);

  return (
    <Card>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          flush();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field
            label="Search jobs"
            hint="ID, custom ID, name, queue, tag or top-level correlation ID."
          >
            <Input
              value={textDraft}
              onChange={(event) => {
                const value = event.target.value;
                setTextState({ base: query.text, value });
                draftsRef.current = { ...draftsRef.current, text: value };
                scheduleFlush();
              }}
              onBlur={() => flush()}
              placeholder="Find observed jobs…"
            />
          </Field>
          <Field label="Queue">
            <Input
              value={queueDraft}
              onChange={(event) => {
                const value = event.target.value;
                setQueueState({ base: query.queue, value });
                draftsRef.current = { ...draftsRef.current, queue: value };
                scheduleFlush();
              }}
              onBlur={() => flush()}
              placeholder="All queues"
            />
          </Field>
          {!failures && (
            <Field label="State">
              <Select
                value={query.state ?? ''}
                onChange={(event) => {
                  const nextState = event.target.value;
                  const incompatible =
                    Boolean(nextState) && nextState !== 'failed' && nextState !== 'dlq';
                  update({
                    state: nextState,
                    ...(incompatible ? { includeDlq: undefined } : {}),
                  });
                }}
              >
                {STATES.map((state) => (
                  <option key={state} value={state}>
                    {state || 'All job states'}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Minimum priority">
            <Input
              type="text"
              inputMode="numeric"
              value={prioDraft}
              onChange={(event) => {
                const value = event.target.value;
                setPrioState({ base: query.minPriority, value });
                draftsRef.current = { ...draftsRef.current, prio: value };
                scheduleFlush();
              }}
              onBlur={() => flush()}
            />
          </Field>
          <Field label="Created from (UTC)">
            <Input
              type="datetime-local"
              value={dateInput(query.createdAfter)}
              onChange={(event) =>
                update({
                  createdAfter: event.target.value
                    ? Date.parse(`${event.target.value}Z`)
                    : undefined,
                })
              }
            />
          </Field>
          <Field label="Created through (UTC)">
            <Input
              type="datetime-local"
              value={dateInput(query.createdBefore)}
              onChange={(event) =>
                update({
                  createdBefore: event.target.value
                    ? Date.parse(`${event.target.value}Z`)
                    : undefined,
                })
              }
            />
          </Field>
        </div>
        <fieldset className="mt-4 flex flex-wrap gap-4 text-sm">
          <legend className="mb-2 text-xs text-muted">Profiles (none selected scans all)</legend>
          {profiles.map((profile) => (
            <label className="flex items-center gap-2" key={profile.id}>
              <input
                type="checkbox"
                checked={query.profiles?.includes(profile.id) ?? false}
                onChange={(event) =>
                  update({
                    profiles: event.target.checked
                      ? [...(query.profiles ?? []), profile.id]
                      : query.profiles?.filter((id) => id !== profile.id),
                  })
                }
              />
              {profile.name}
            </label>
          ))}
        </fieldset>
      </form>
    </Card>
  );
}
