import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/form';
import { bq } from '@/lib/bq';
import {
  currentControlConnectionEpoch,
  useControlConnectionEpoch,
} from '@/lib/controlConnectionEpoch';
import { useScopedState } from '@/lib/useScopedState';
import { parseJobActionNumber } from './jobActionValidation';

const WAIT_TIMEOUT_MS = 15_000;

export function ProgressAction({
  disabled,
  onSubmit,
}: {
  disabled: boolean;
  onSubmit: (progress: number, message?: string) => void;
}) {
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const parsed = parseJobActionNumber(value, 'progress');

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && parsed.ok) {
          const trimmed = message.trim();
          onSubmit(parsed.value, trimmed || undefined);
        }
      }}
    >
      <div className="flex gap-2">
        <Input
          type="number"
          min={0}
          max={100}
          step="any"
          name="job-progress"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Set progress (0–100)"
          aria-label="Set progress (0–100)"
          className="h-8 text-xs"
        />
        <Button type="submit" size="sm" disabled={disabled || !parsed.ok}>
          Progress
        </Button>
      </div>
      <Input
        type="text"
        name="job-progress-message"
        value={message}
        maxLength={512}
        autoComplete="off"
        onChange={(event) => setMessage(event.target.value)}
        placeholder="Progress message (optional)"
        aria-label="Progress message (optional)"
        className="h-8 text-xs"
      />
      {!parsed.ok && value.trim() && (
        <span role="alert" className="text-[0.786rem] text-danger">
          {parsed.msg}
        </span>
      )}
    </form>
  );
}

export function WaitForJobAction({
  jobId,
  disabled,
  onRefresh,
}: {
  jobId: string;
  disabled: boolean;
  onRefresh?: () => void;
}) {
  const connectionEpoch = useControlConnectionEpoch();
  const waitScope = `${connectionEpoch}\u0000${jobId}`;
  const [waiting, setWaiting] = useScopedState(waitScope, false);
  const [feedback, setFeedback] = useScopedState<{ ok: boolean; text: string } | null>(
    waitScope,
    null
  );
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [waitScope]);

  const cancelWait = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setWaiting(false);
    setFeedback({ ok: true, text: 'Wait cancelled.' });
  };

  const startWait = async () => {
    if (waiting || disabled) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    const myEpoch = connectionEpoch;
    controllerRef.current = controller;
    setWaiting(true);
    setFeedback(null);
    const isCurrent = () =>
      mountedRef.current &&
      !controller.signal.aborted &&
      controllerRef.current === controller &&
      currentControlConnectionEpoch() === myEpoch;
    try {
      const result = await bq.waitForJob(jobId, WAIT_TIMEOUT_MS, controller.signal);
      if (!isCurrent()) return;
      if (result.completed) {
        setFeedback({ ok: true, text: 'Job completed ✓' });
      } else if (result.error) {
        setFeedback({ ok: false, text: result.error });
      } else {
        setFeedback({ ok: true, text: 'Still in progress after 15s wait.' });
      }
      onRefresh?.();
    } catch (caught) {
      if (!isCurrent()) return;
      setFeedback({ ok: false, text: (caught as Error).message });
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        if (mountedRef.current && currentControlConnectionEpoch() === myEpoch) {
          setWaiting(false);
        }
      }
    }
  };

  return (
    <div className="flex flex-col gap-1.5 border-t border-line pt-2">
      {waiting ? (
        <Button size="sm" variant="warning" onClick={cancelWait}>
          Cancel wait (15s)
        </Button>
      ) : (
        <Button size="sm" disabled={disabled} onClick={() => void startWait()}>
          Wait for completion (15s)
        </Button>
      )}
      {feedback && (
        <span
          role={feedback.ok ? 'status' : 'alert'}
          className={feedback.ok ? 'text-[0.786rem] text-muted' : 'text-[0.786rem] text-danger'}
        >
          {feedback.text}
        </span>
      )}
    </div>
  );
}
