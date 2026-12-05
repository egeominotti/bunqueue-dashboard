import { type MutableRefObject, useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/form';
import { formatDateTime } from '@/lib/format';
import { logLevelTone, toJobLogLine } from './jobLogLine';
import type { LogLevel } from './jobLogsTransport';

interface JobLogsViewProps {
  logs: unknown[];
  count: number;
  loading: boolean;
  busy: boolean;
  error: string | null;
  message: string;
  level: LogLevel;
  draftRevision: MutableRefObject<number>;
  setMessage: (value: string) => void;
  setLevel: (value: LogLevel) => void;
  load: () => void;
  clear: () => void;
  add: (message: string, level: string) => void;
}

export function JobLogsView(props: JobLogsViewProps) {
  const { logs, count, loading, busy, error, message, level, draftRevision } = props;
  const formattedLogs = useMemo(() => logs.map(toJobLogLine), [logs]);
  return (
    <Card>
      <CardHeader
        title="Logs"
        action={
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-faint">{count}</span>
            <Button size="sm" variant="ghost" disabled={loading || busy} onClick={props.load}>
              Refresh
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={busy || logs.length === 0}
              onClick={props.clear}
            >
              Clear logs
            </Button>
          </div>
        }
      />
      {error && <p className="mb-2 text-xs text-danger">{error}</p>}
      {logs.length === 0 ? (
        <p className="text-xs text-faint">No log lines recorded for this job.</p>
      ) : (
        <ol className="flex max-h-64 flex-col gap-1 overflow-auto rounded-lg bg-surface-2 p-3">
          {formattedLogs.map((line, index) => (
            <li
              // oxlint-disable-next-line react/no-array-index-key -- append-only server log, stable order
              key={index}
              className="flex gap-2 font-mono text-xs text-muted"
            >
              {line.time !== null && (
                <time
                  dateTime={new Date(line.time).toISOString()}
                  className="shrink-0 whitespace-nowrap text-faint tnum"
                >
                  {formatDateTime(line.time)}
                </time>
              )}
              {line.level && (
                <span
                  className={`w-12 shrink-0 font-semibold uppercase ${logLevelTone(line.level)}`}
                >
                  {line.level}
                </span>
              )}
              <span className="min-w-0 whitespace-pre-wrap break-words text-fg">
                {line.message}
              </span>
            </li>
          ))}
        </ol>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const submitted = event.currentTarget.elements.namedItem(
            'job-log-message'
          ) as HTMLInputElement | null;
          const submittedLevel = event.currentTarget.elements.namedItem(
            'job-log-level'
          ) as HTMLSelectElement | null;
          props.add(submitted?.value ?? message, submittedLevel?.value ?? level);
        }}
      >
        <Input
          aria-label="Log message"
          name="job-log-message"
          autoComplete="off"
          value={message}
          onInput={(event) => {
            // Mutable ref updated by an input event, not a state snapshot.
            // oxlint-disable-next-line react/immutability
            draftRevision.current += 1;
            props.setMessage(event.currentTarget.value);
          }}
          placeholder="Add a log line…"
          className="h-8 flex-1 text-xs"
        />
        <Select
          aria-label="Log level"
          name="job-log-level"
          value={level}
          onChange={(event) => {
            // Mutable ref updated by a change event, not a state snapshot.
            // oxlint-disable-next-line react/immutability
            draftRevision.current += 1;
            props.setLevel(event.target.value as LogLevel);
          }}
          className="h-8 w-24 text-xs"
        >
          <option value="info">info</option>
          <option value="warn">warn</option>
          <option value="error">error</option>
        </Select>
        <Button type="submit" size="sm" disabled={busy || message.trim() === ''}>
          Add
        </Button>
      </form>
    </Card>
  );
}
