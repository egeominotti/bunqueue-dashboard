import { useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { SegmentedControl } from '@/components/ui/form';
import { IconCheck, IconClose, IconCopy, IconSearch } from '@/components/ui/icons';
import { bq } from '@/lib/bq';
import { cn } from '@/lib/cn';
import { usePolledData } from '@/lib/usePolledData';
import {
  buildLogText,
  downloadProcessLogs,
  LOG_WINDOW_STEP,
  prepareLogLine,
  STREAMS,
  type StreamFilter,
  toneFor,
} from './processLogsModel';

export { downloadProcessLogs } from './processLogsModel';

/**
 * Live tail of the managed bunqueue process's stdout/stderr + agent system
 * messages, with stream filtering, text search, timestamps, a follow toggle,
 * tail windowing, and lazy copy / download.
 */
export function ProcessLogs() {
  const { data, error, loading, refetch } = usePolledLogs();
  const lines = useMemo(() => data?.lines ?? [], [data]);

  const [stream, setStream] = useState<StreamFilter>('all');
  const [search, setSearch] = useState('');
  const [follow, setFollow] = useState(true);
  const [showTimes, setShowTimes] = useState(false);
  const filterKey = `${stream}\u0000${search}`;
  const [windowState, setWindowState] = useState({ key: filterKey, limit: LOG_WINDOW_STEP });
  const visibleLimit = windowState.key === filterKey ? windowState.limit : LOG_WINDOW_STEP;
  const scrollRef = useRef<HTMLDivElement>(null);

  const preparedLines = useMemo(() => lines.map(prepareLogLine), [lines]);
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return preparedLines.filter(
      (l) => (stream === 'all' || l.stream === stream) && (!term || l.lower.includes(term))
    );
  }, [preparedLines, stream, search]);

  const hiddenCount = Math.max(0, shown.length - visibleLimit);
  const visible = useMemo(
    () => (hiddenCount > 0 ? shown.slice(hiddenCount) : shown),
    [shown, hiddenCount]
  );

  // Follow the tail only while enabled, tracking lastSeq so buffer rollovers still scroll.
  const lastSeq = shown[shown.length - 1]?.seq;
  useEffect(() => {
    if (!follow) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown.length, lastSeq, follow]);

  const getLogText = () => buildLogText(shown, showTimes);
  const download = () => downloadProcessLogs(getLogText());

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h3 className="mr-1 text-base font-semibold text-fg">Process logs</h3>
        <SegmentedControl options={STREAMS} value={stream} onChange={setStream} />
        <div className="relative min-w-40 flex-1">
          <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter log lines"
            name="process-log-filter"
            autoComplete="off"
            placeholder="Filter…"
            className="h-8 w-full rounded-lg border border-line bg-surface-2 pl-8 pr-2 text-xs text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
        </div>
        <Toggle on={follow} onClick={() => setFollow((v) => !v)} label="Follow" />
        <Toggle on={showTimes} onClick={() => setShowTimes((v) => !v)} label="Times" />
        <CopyLogsButton getText={getLogText} />
        <button
          type="button"
          onClick={download}
          disabled={shown.length === 0}
          className="rounded-md border border-line bg-surface-2 px-2 py-1 text-xs text-muted transition-colors hover:text-fg disabled:opacity-40"
        >
          Download
        </button>
      </div>

      {error && data && (
        <div className="border-b border-line px-4 pt-3 font-sans">
          <OfflineBanner
            message={`Process-log refresh failed — showing the last received lines. ${error.message}`}
            onRetry={refetch}
          />
        </div>
      )}

      <div
        ref={scrollRef}
        className="max-h-80 min-h-40 overflow-y-auto p-4 font-mono text-xs leading-relaxed"
      >
        {loading && !data && !error ? (
          <div className="font-sans">
            <LoadingState label="Loading process logs…" />
          </div>
        ) : error && !data ? (
          <div className="font-sans">
            <ErrorState error={error} onRetry={refetch} />
          </div>
        ) : shown.length === 0 ? (
          <p className="text-faint">
            {lines.length === 0 ? 'No output yet.' : 'No lines match the current filter.'}
          </p>
        ) : (
          <>
            {hiddenCount > 0 && (
              <div className="mb-2 flex items-center gap-2 font-sans">
                <button
                  type="button"
                  onClick={() =>
                    setWindowState({ key: filterKey, limit: visibleLimit + LOG_WINDOW_STEP })
                  }
                  className="rounded-md border border-line bg-surface-2 px-2 py-1 text-[0.786rem] text-muted transition-colors hover:text-fg"
                >
                  Show older lines ({hiddenCount} hidden)
                </button>
              </div>
            )}
            {visible.map((l) => (
              <div key={l.seq} className={cn('whitespace-pre-wrap', toneFor(l.stream))}>
                {showTimes && <span className="mr-2 text-faint">{l.time}</span>}
                {l.line}
              </div>
            ))}
          </>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[0.786rem] text-faint">
        <span>
          {error && !data
            ? 'logs unavailable'
            : shown.length === lines.length
              ? `${lines.length} lines`
              : `${shown.length} of ${lines.length} lines`}
        </span>
        <span>{error ? 'refresh failed' : follow ? 'following tail' : 'paused'}</span>
      </div>
    </Card>
  );
}

function CopyLogsButton({ getText }: { getText: () => string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = async () => {
    const value = getText();
    let ok = false;
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(value);
        ok = true;
      } catch {
        // Fall through to execCommand copy.
      }
    }
    if (!mounted.current) return;
    if (!ok) {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      try {
        ta.select();
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      } finally {
        ta.remove();
      }
    }
    if (!mounted.current) return;
    setState(ok ? 'copied' : 'failed');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (mounted.current) setState('idle');
    }, 1500);
  };

  const label =
    state === 'copied'
      ? 'Copied to clipboard'
      : state === 'failed'
        ? 'Copy failed'
        : 'Copy to clipboard';

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      title={label}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-faint transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {state === 'copied' ? (
        <IconCheck className="size-3.5 text-success" />
      ) : state === 'failed' ? (
        <IconClose className="size-3.5 text-danger" />
      ) : (
        <IconCopy className="size-3.5" />
      )}
    </button>
  );
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'rounded-md border px-2 py-1 text-xs transition-colors',
        on
          ? 'border-accent/40 bg-accent/10 text-accent'
          : 'border-line bg-surface-2 text-muted hover:text-fg'
      )}
    >
      {label}
    </button>
  );
}

function usePolledLogs() {
  return usePolledData((signal) => bq.control.logs(signal), []);
}
