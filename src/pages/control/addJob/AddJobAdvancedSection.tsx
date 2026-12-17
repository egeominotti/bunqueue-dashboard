import { Field, Input } from '@/components/ui/form';
import { NumberField, TextField, ToggleRow } from './AddJobFields';
import type { AddJobFormValues, SetAddJobValue } from './formModel';
import { MAX_DELAY_MS, MAX_DURATION_MS } from './options';

export function AddJobAdvancedSection({
  values,
  setValue,
}: {
  values: AddJobFormValues;
  setValue: SetAddJobValue;
}) {
  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="mb-3 text-[0.786rem] uppercase tracking-wider text-faint">Advanced</div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <TextField
          label="Tags"
          hint="comma-separated"
          name="tags"
          value={values.tags}
          placeholder="email, urgent"
          onChange={(value) => setValue('tags', value)}
        />
        <TextField
          label="Group ID"
          name="group-id"
          value={values.groupId}
          placeholder="—"
          onChange={(value) => setValue('groupId', value)}
        />
        <NumberField
          label="Group max size"
          hint="Atomic pending-job cap"
          name="group-max-size"
          value={values.groupMaxSize}
          min={1}
          max={Number.MAX_SAFE_INTEGER}
          placeholder="—"
          onChange={(value) => setValue('groupMaxSize', value)}
        />
        <NumberField
          label="Stall timeout (ms)"
          hint="routed via bulk"
          name="stall-timeout"
          value={values.stallTimeout}
          min={0}
          max={MAX_DURATION_MS}
          placeholder="—"
          onChange={(value) => setValue('stallTimeout', value)}
        />
        <NumberField
          label="Stack trace limit"
          hint="0–10000 (bulk)"
          name="stack-trace-limit"
          value={values.stackTraceLimit}
          min={0}
          max={10_000}
          placeholder="10"
          onChange={(value) => setValue('stackTraceLimit', value)}
        />
        <TextField
          label="Depends on"
          hint="parent job ids, comma-separated"
          name="depends-on"
          value={values.dependsOn}
          placeholder="job-id-1, job-id-2"
          onChange={(value) => setValue('dependsOn', value)}
        />
        <TextField
          label="Unique key"
          hint="dedup key"
          name="unique-key"
          value={values.uniqueKey}
          placeholder="—"
          onChange={(value) => setValue('uniqueKey', value)}
        />
        <NumberField
          label="Dedup TTL (ms)"
          hint="requires Unique key"
          name="dedup-ttl"
          value={values.dedupTtl}
          min={1}
          max={MAX_DELAY_MS}
          placeholder="—"
          onChange={(value) => setValue('dedupTtl', value)}
        />
        <div className="flex min-w-0 flex-wrap items-end gap-4 pb-1.5">
          <ToggleRow
            label="dedup.extend"
            controlLabel="dedup extend"
            checked={values.dedupExtend}
            onChange={(checked) => setValue('dedupExtend', checked)}
          />
          <ToggleRow
            label="dedup.replace"
            controlLabel="dedup replace"
            checked={values.dedupReplace}
            onChange={(checked) => setValue('dedupReplace', checked)}
          />
          <ToggleRow
            label="dedup.keepLastIfActive"
            controlLabel="dedup keep last if active"
            checked={values.dedupKeepLastIfActive}
            onChange={(checked) => setValue('dedupKeepLastIfActive', checked)}
          />
        </div>
        <NumberField
          label="Keep completed count"
          hint="max retained jobs"
          name="keep-complete-count"
          value={values.keepCompleteCount}
          min={0}
          max={Number.MAX_SAFE_INTEGER}
          placeholder="—"
          onChange={(value) => setValue('keepCompleteCount', value)}
        />
        <NumberField
          label="Keep completed age (s)"
          hint="max retained seconds"
          name="keep-complete-age"
          value={values.keepCompleteAge}
          min={0}
          max={Number.MAX_SAFE_INTEGER}
          placeholder="—"
          onChange={(value) => setValue('keepCompleteAge', value)}
        />
        <NumberField
          label="Keep failed count"
          hint="max retained failures"
          name="keep-fail-count"
          value={values.keepFailCount}
          min={0}
          max={Number.MAX_SAFE_INTEGER}
          placeholder="—"
          onChange={(value) => setValue('keepFailCount', value)}
        />
        <NumberField
          label="Keep failed age (s)"
          hint="max retained seconds"
          name="keep-fail-age"
          value={values.keepFailAge}
          min={0}
          max={Number.MAX_SAFE_INTEGER}
          placeholder="—"
          onChange={(value) => setValue('keepFailAge', value)}
        />
      </div>

      <div className="mt-4 border-t border-line/60 pt-4">
        <div className="mb-3 text-[0.786rem] uppercase tracking-wider text-faint">Repeat</div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <NumberField
            label="Repeat every (ms)"
            hint="interval ms"
            name="repeat-every"
            value={values.repeatEvery}
            min={1}
            max={MAX_DELAY_MS}
            placeholder="60000"
            onChange={(value) => setValue('repeatEvery', value)}
          />
          <TextField
            label="Repeat pattern"
            hint="cron expression"
            name="repeat-pattern"
            value={values.repeatPattern}
            placeholder="0 9 * * *"
            onChange={(value) => setValue('repeatPattern', value)}
          />
          <NumberField
            label="Repeat limit"
            hint="max runs"
            name="repeat-limit"
            value={values.repeatLimit}
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            placeholder="—"
            onChange={(value) => setValue('repeatLimit', value)}
          />
          <TextField
            label="Repeat timezone"
            hint="IANA timezone"
            name="repeat-tz"
            value={values.repeatTz}
            placeholder="UTC"
            onChange={(value) => setValue('repeatTz', value)}
          />
          <Field label="Repeat start date" hint="(local time)">
            <Input
              type="datetime-local"
              name="repeat-start-date"
              value={values.repeatStartDate}
              onChange={(event) => setValue('repeatStartDate', event.target.value)}
            />
          </Field>
          <Field label="Repeat end date" hint="(local time)">
            <Input
              type="datetime-local"
              name="repeat-end-date"
              value={values.repeatEndDate}
              onChange={(event) => setValue('repeatEndDate', event.target.value)}
            />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <ToggleRow
            label="immediately"
            controlLabel="repeat immediately"
            checked={values.repeatImmediately}
            onChange={(checked) => setValue('repeatImmediately', checked)}
          />
        </div>
        <div className="mt-3">
          <Field
            label="Repeat policy (JSON)"
            hint='Optional raw JSON override, e.g. {"pattern":"0 9 * * *","tz":"UTC","limit":10}'
          >
            <textarea
              name="repeat-policy"
              value={values.repeatText}
              onChange={(event) => setValue('repeatText', event.target.value)}
              rows={2}
              spellCheck={false}
              placeholder='{"pattern": "0 9 * * *", "tz": "UTC"}'
              className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-xs text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
          </Field>
        </div>
      </div>
    </div>
  );
}
