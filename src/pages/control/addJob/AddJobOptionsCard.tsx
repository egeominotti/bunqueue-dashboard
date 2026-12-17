import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/form';
import { AddJobAdvancedSection } from './AddJobAdvancedSection';
import { NumberField, ToggleRow } from './AddJobFields';
import type { AddJobFormValues, SetAddJobValue } from './formModel';
import { MAX_DELAY_MS, MAX_DURATION_MS, MAX_GROUP_PRIORITY } from './options';

export function AddJobOptionsCard({
  values,
  setValue,
}: {
  values: AddJobFormValues;
  setValue: SetAddJobValue;
}) {
  return (
    <Card>
      <CardHeader title="Options" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <NumberField
          label={values.groupId.trim() ? 'Group priority' : 'Priority'}
          hint={values.groupId.trim() ? '0 is highest within this group' : undefined}
          name="priority"
          value={values.priority}
          min={values.groupId.trim() ? 0 : -1_000_000}
          max={values.groupId.trim() ? MAX_GROUP_PRIORITY : 1_000_000}
          placeholder="0"
          onChange={(value) => setValue('priority', value)}
        />
        <NumberField
          label="Weight"
          hint="cost units (default 1)"
          name="weight"
          value={values.weight}
          min={1}
          max={Number.MAX_SAFE_INTEGER}
          placeholder="1"
          onChange={(value) => setValue('weight', value)}
        />
        <NumberField
          label="Delay (ms)"
          name="delay"
          value={values.delay}
          min={0}
          max={MAX_DELAY_MS}
          placeholder="0"
          disabled={values.runAt.trim() !== ''}
          onChange={(value) => setValue('delay', value)}
        />
        <Field
          label="Run at"
          hint={
            values.runAt.trim()
              ? 'Overrides Delay — derived from this time (local time).'
              : '(local time)'
          }
        >
          <Input
            type="datetime-local"
            name="run-at"
            value={values.runAt}
            onChange={(event) => setValue('runAt', event.target.value)}
          />
        </Field>
        <NumberField
          label="Max attempts"
          hint="blank = server default"
          name="max-attempts"
          value={values.maxAttempts}
          min={1}
          max={1000}
          placeholder="3"
          onChange={(value) => setValue('maxAttempts', value)}
        />
        <NumberField
          label="Backoff (ms)"
          hint="blank = server default (1000)"
          name="backoff"
          value={values.backoff}
          min={0}
          max={MAX_DURATION_MS}
          placeholder="1000"
          onChange={(value) => setValue('backoff', value)}
        />
        <Field label="Backoff strategy" hint="flat delay unless set">
          <Select
            name="backoff-strategy"
            value={values.backoffType}
            onChange={(event) =>
              setValue('backoffType', event.target.value as AddJobFormValues['backoffType'])
            }
          >
            <option value="">flat</option>
            <option value="fixed">fixed</option>
            <option value="exponential">exponential</option>
            {values.backoffType !== '' &&
              values.backoffType !== 'fixed' &&
              values.backoffType !== 'exponential' && (
                <option value={values.backoffType}>{values.backoffType}</option>
              )}
          </Select>
        </Field>
        <NumberField
          label="Backoff max delay (ms)"
          hint="cap for fixed/exponential"
          name="backoff-max-delay"
          value={values.backoffMaxDelay}
          min={0}
          max={MAX_DURATION_MS}
          placeholder="—"
          onChange={(value) => setValue('backoffMaxDelay', value)}
        />
        <Field label="Backoff jitter (0-1)" hint="0 = deterministic">
          <Input
            type="number"
            min={0}
            max={1}
            step="0.05"
            name="backoff-jitter"
            value={values.backoffJitter}
            onChange={(event) => setValue('backoffJitter', event.target.value)}
            placeholder="0.5"
          />
        </Field>
        <NumberField
          label="Timeout (ms)"
          name="timeout"
          value={values.timeout}
          min={0}
          max={MAX_DURATION_MS}
          placeholder="—"
          onChange={(value) => setValue('timeout', value)}
        />
        <NumberField
          label="TTL (ms)"
          hint="blank = no expiry"
          name="ttl"
          value={values.ttl}
          min={0}
          max={MAX_DELAY_MS}
          placeholder="—"
          onChange={(value) => setValue('ttl', value)}
        />
        <Field label="Custom job ID">
          <Input
            name="custom-job-id"
            value={values.jobId}
            onChange={(event) => setValue('jobId', event.target.value)}
            placeholder="idempotency key"
          />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-6">
        <ToggleRow
          label="removeOnComplete"
          checked={values.removeOnComplete}
          onChange={(checked) => setValue('removeOnComplete', checked)}
        />
        <ToggleRow
          label="removeOnFail"
          checked={values.removeOnFail}
          onChange={(checked) => setValue('removeOnFail', checked)}
        />
        <ToggleRow
          label="durable"
          checked={values.durable}
          onChange={(checked) => setValue('durable', checked)}
        />
        <ToggleRow
          label="lifo"
          checked={values.lifo}
          onChange={(checked) => setValue('lifo', checked)}
        />
      </div>
      <AddJobAdvancedSection values={values} setValue={setValue} />
    </Card>
  );
}
