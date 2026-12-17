import { Field, Input } from '@/components/ui/form';
import {
  type GroupInputs,
  MAX_CONCURRENCY_TTL_SECONDS,
  MAX_GROUP_LIMIT,
  type ParsedGroupInputs,
} from './queueGroupModel';

type NumericKey = Exclude<keyof GroupInputs, 'groupId'>;

interface NumericField {
  key: NumericKey;
  label: string;
  hint?: string;
  min: number;
  max?: number;
  step?: number | 'any';
  placeholder?: string;
  invalid: (parsed: ParsedGroupInputs) => boolean;
}

const FIELDS: readonly NumericField[] = [
  {
    key: 'maxJobs',
    label: 'TTL maxJobs',
    hint: 'Optional',
    min: 0,
    max: MAX_GROUP_LIMIT,
    invalid: (parsed) => parsed.thresholdValue === null,
  },
  {
    key: 'maxCount',
    label: 'Groups maxCount',
    min: 1,
    max: MAX_GROUP_LIMIT,
    invalid: (parsed) => parsed.maxCountValue === null,
  },
  {
    key: 'start',
    label: 'Jobs start',
    min: 0,
    max: MAX_GROUP_LIMIT,
    invalid: (parsed) => !parsed.pageRange,
  },
  {
    key: 'end',
    label: 'Jobs end',
    hint: 'Inclusive; max 100',
    min: 0,
    max: MAX_GROUP_LIMIT,
    invalid: (parsed) => !parsed.pageRange,
  },
  {
    key: 'rateMax',
    label: 'Rate max',
    min: 1,
    invalid: (parsed) => parsed.rateMaxValue === null,
  },
  {
    key: 'duration',
    label: 'Duration (ms)',
    min: 1,
    invalid: (parsed) => parsed.durationValue === null,
  },
  {
    key: 'concurrency',
    label: 'Concurrency',
    min: 1,
    invalid: (parsed) => parsed.concurrencyValue === null,
  },
  {
    key: 'concurrencyTtl',
    label: 'Concurrency TTL (s)',
    hint: 'Blank = permanent',
    min: 0,
    max: MAX_CONCURRENCY_TTL_SECONDS,
    step: 'any',
    placeholder: 'Permanent',
    invalid: (parsed) => parsed.concurrencyTtlValue === null,
  },
];

export function QueueGroupInputs({
  inputs,
  parsed,
  onGroupIdChange,
  onChange,
}: {
  inputs: GroupInputs;
  parsed: ParsedGroupInputs;
  onGroupIdChange: (groupId: string) => void;
  onChange: (key: NumericKey, value: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-9">
      <Field label="Group ID">
        <Input
          value={inputs.groupId}
          maxLength={256}
          aria-invalid={!parsed.id}
          onChange={(event) => onGroupIdChange(event.target.value)}
        />
      </Field>
      {FIELDS.map((field) => (
        <Field key={field.key} label={field.label} hint={field.hint}>
          <Input
            type="number"
            min={field.min}
            max={field.max}
            step={field.step ?? 1}
            placeholder={field.placeholder}
            aria-invalid={field.invalid(parsed)}
            value={inputs[field.key]}
            onChange={(event) => onChange(field.key, event.target.value)}
          />
        </Field>
      ))}
    </div>
  );
}
