import { useEffect, useMemo, useState } from 'react';
import { Field, Input, SegmentedControl } from '@/components/ui/form';
import { cn } from '@/lib/cn';
import { nextCronRuns } from '@/lib/cronPreview';
import { formatDateTime } from '@/lib/format';
import { MAX_JOB_DATA_CHARS } from '../AddJob';
import { type CronFormValues, everyPreview, MAX_DELAY_MS, type SetCronFormValue } from './model';

const CRON_PRESETS = [
  { label: 'Every 5m', value: '*/5 * * * *' },
  { label: 'Hourly', value: '0 * * * *' },
  { label: 'Daily 09:00', value: '0 9 * * *' },
  { label: 'Midnight', value: '0 0 * * *' },
] as const;

export function CronPrimaryFields({
  values,
  setValue,
  queueNames = [],
}: {
  values: CronFormValues;
  setValue: SetCronFormValue;
  queueNames?: string[];
}) {
  const [previewAnchorMs, setPreviewAnchorMs] = useState(() => Date.now());
  const trimmedSchedule = values.schedule.trim();
  const shouldPreview = values.mode === 'cron' && Boolean(trimmedSchedule);
  useEffect(() => {
    if (!shouldPreview) return;
    const timer = setInterval(() => setPreviewAnchorMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [shouldPreview]);
  const preview = useMemo(
    () => (shouldPreview ? nextCronRuns(trimmedSchedule, 3, previewAnchorMs) : null),
    [shouldPreview, trimmedSchedule, previewAnchorMs]
  );
  const intervalPreview = everyPreview(values.every);

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name">
          <Input
            name="cron-name"
            autoComplete="off"
            maxLength={256}
            value={values.name}
            onChange={(event) => setValue('name', event.target.value)}
            placeholder="daily-report"
          />
        </Field>
        <Field label="Queue" htmlFor="cron-queue">
          <Input
            id="cron-queue"
            list="cron-queue-options"
            name="cron-queue"
            autoComplete="off"
            maxLength={256}
            value={values.queue}
            onChange={(event) => setValue('queue', event.target.value)}
            placeholder="reports"
          />
          <datalist id="cron-queue-options">
            {queueNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <Field
          label="Spawned job name"
          hint="First-class worker routing name; separate from schedule data."
        >
          <Input
            name="cron-job-name"
            autoComplete="off"
            maxLength={256}
            value={values.jobName}
            onChange={(event) => setValue('jobName', event.target.value)}
            placeholder="default"
          />
        </Field>
      </div>

      <div className="flex flex-col items-start gap-3">
        <SegmentedControl
          label="Schedule type"
          options={['cron', 'every'] as const}
          value={values.mode}
          onChange={(mode) => {
            if (mode === 'cron') setPreviewAnchorMs(Date.now());
            setValue('mode', mode);
          }}
        />
        {values.mode === 'cron' ? (
          <div className="w-full">
            <Field
              label="Cron expression"
              hint="Standard 5-field syntax, 6 fields with leading seconds, or an official @hourly/@daily-style shortcut. Croner extensions L/W/#/? are rejected by Bunqueue."
            >
              <Input
                name="cron-expression"
                autoComplete="off"
                value={values.schedule}
                onChange={(event) => {
                  setPreviewAnchorMs(Date.now());
                  setValue('schedule', event.target.value);
                }}
                placeholder="0 9 * * *"
              />
            </Field>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {CRON_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setPreviewAnchorMs(Date.now());
                    setValue('schedule', preset.value);
                  }}
                  className={cn(
                    'rounded-md border px-2 py-0.5 text-[0.786rem] font-medium transition-colors',
                    trimmedSchedule === preset.value
                      ? 'border-accent/50 bg-accent/10 text-accent'
                      : 'border-line bg-surface-2 text-muted hover:text-fg'
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <Field label="Every (ms)">
                <Input
                  type="number"
                  min={1}
                  max={MAX_DELAY_MS}
                  step={1}
                  name="cron-interval"
                  autoComplete="off"
                  value={values.every}
                  onChange={(event) => setValue('every', event.target.value)}
                  placeholder="30000"
                />
              </Field>
            </div>
            {values.every.trim() !== '' && (
              <span className={cn('pb-2 text-xs', intervalPreview ? 'text-muted' : 'text-danger')}>
                {intervalPreview ?? 'not a valid interval'}
              </span>
            )}
          </div>
        )}
      </div>

      {values.mode === 'cron' && values.schedule.trim() && preview && (
        <div className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs">
          {preview.valid ? (
            preview.runs.length ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {/* nextCronRuns evaluates in the browser's timezone, never the server's. */}
                <span className="text-faint">Next runs (browser-local time):</span>
                {preview.runs.map((run) => (
                  <span key={run} className="font-mono text-muted">
                    {formatDateTime(run)}
                  </span>
                ))}
                <span className="text-faint">
                  {values.timezone.trim()
                    ? `— server evaluates in ${values.timezone.trim()}`
                    : '— no timezone set: the server evaluates in its own timezone, which may differ'}
                </span>
              </div>
            ) : (
              <span className="text-warning">Valid, but no runs in the next few years.</span>
            )
          ) : (
            <span className="text-warning">
              Unsupported expression: {preview.error} Fix it before creating the schedule.
            </span>
          )}
        </div>
      )}

      <Field label="Data (JSON)">
        <textarea
          name="cron-data"
          value={values.dataText}
          onChange={(event) => setValue('dataText', event.target.value)}
          maxLength={MAX_JOB_DATA_CHARS}
          rows={3}
          spellCheck={false}
          className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-sm text-fg placeholder:text-faint transition-colors focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/30"
        />
      </Field>
    </>
  );
}
