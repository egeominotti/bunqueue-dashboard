import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { bq } from '@/lib/bq';
import { serverHeadersFor } from '@/lib/bq/transport';
import type { JobStreamChunk } from '@/lib/bq/types';
import { useControlConnectionEpoch } from '@/lib/controlConnectionEpoch';
import { formatDateTime } from '@/lib/format';
import { type SseFrame, streamEvents } from '@/lib/sse';
import { opaqueHttpPathSegment } from '@/lib/upstreamPaths';
import { useScopedState } from '@/lib/useScopedState';

const MAX_DISPLAY_CHUNKS = 1024;

interface StreamState {
  loaded: boolean;
  chunks: JobStreamChunk[];
  closed: boolean;
  doneState: string | null;
  truncated: boolean;
  streaming: boolean;
  error: string | null;
}

const INITIAL_STREAM_STATE: StreamState = {
  loaded: false,
  chunks: [],
  closed: false,
  doneState: null,
  truncated: false,
  streaming: false,
  error: null,
};

function mergeChunks(
  existing: readonly JobStreamChunk[],
  incoming: readonly JobStreamChunk[]
): JobStreamChunk[] {
  if (incoming.length === 0) return [...existing];
  const bySeq = new Map<number, JobStreamChunk>();
  for (const chunk of existing) bySeq.set(chunk.seq, chunk);
  for (const chunk of incoming) {
    if (typeof chunk.seq === 'number' && Number.isSafeInteger(chunk.seq)) {
      bySeq.set(chunk.seq, chunk);
    }
  }
  const sorted = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
  return sorted.length > MAX_DISPLAY_CHUNKS
    ? sorted.slice(sorted.length - MAX_DISPLAY_CHUNKS)
    : sorted;
}

function formatChunkText(chunks: readonly JobStreamChunk[]): string {
  const allStrings = chunks.length > 0 && chunks.every((c) => typeof c.data === 'string');
  if (allStrings) return chunks.map((c) => String(c.data)).join('');
  return chunks
    .map((c) => {
      const text = typeof c.data === 'string' ? c.data : JSON.stringify(c.data);
      return `[#${c.seq} ${c.event}] ${text}`;
    })
    .join('\n');
}

export function JobStreamPanel({
  jobId,
  jobState,
  defaultOpen = false,
}: {
  jobId: string;
  jobState?: string;
  defaultOpen?: boolean;
}) {
  const connectionEpoch = useControlConnectionEpoch();
  const scopeKey = `${connectionEpoch}:${jobId}`;
  const [open, setOpen] = useScopedState(scopeKey, defaultOpen);
  const [state, setState] = useScopedState<StreamState>(scopeKey, INITIAL_STREAM_STATE);
  const [reloadNonce, setReloadNonce] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const jobStateRef = useRef(jobState);
  useLayoutEffect(() => {
    jobStateRef.current = jobState;
  }, [jobState]);

  const stopLive = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState((prev) => (prev.streaming ? { ...prev, streaming: false } : prev));
  }, [setState]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const target = bq.captureServerRequestTarget();
    const headers = { ...serverHeadersFor(target) };

    const run = async () => {
      let lastSeq = 0;
      let shouldFollow = jobStateRef.current === 'active';
      try {
        const snap = await bq.jobStreamSnapshot(jobId, {}, controller.signal);
        if (controller.signal.aborted) return;
        const chunks = Array.isArray(snap.data?.chunks) ? snap.data.chunks : [];
        const closed = Boolean(snap.data?.closed);
        for (const chunk of chunks) {
          if (typeof chunk.seq === 'number' && chunk.seq > lastSeq) lastSeq = chunk.seq;
        }
        shouldFollow = !closed && (jobStateRef.current === 'active' || chunks.length > 0);
        setState((prev) => ({
          loaded: true,
          chunks: mergeChunks(prev.chunks, chunks),
          closed,
          doneState: typeof snap.data?.state === 'string' ? snap.data.state : prev.doneState,
          truncated: Boolean(snap.data?.truncated) || prev.truncated,
          streaming: shouldFollow,
          error: null,
        }));
      } catch (caught) {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loaded: true,
          streaming: false,
          error: caught instanceof Error ? caught.message : String(caught),
        }));
        return;
      }

      if (!shouldFollow || controller.signal.aborted) return;
      const streamUrl = `${target.baseUrl}/jobs/${encodeURIComponent(opaqueHttpPathSegment(jobId))}/stream`;
      const onFrame = (frame: SseFrame) => {
        if (frame.event === 'done') {
          const payload =
            frame.data && typeof frame.data === 'object'
              ? (frame.data as Record<string, unknown>)
              : {};
          setState((prev) => ({
            ...prev,
            closed: true,
            streaming: false,
            doneState: typeof payload.state === 'string' ? payload.state : prev.doneState,
            truncated: Boolean(payload.truncated) || prev.truncated,
          }));
          controller.abort();
          return;
        }
        const raw =
          frame.data && typeof frame.data === 'object'
            ? (frame.data as Record<string, unknown>)
            : null;
        const seq =
          typeof raw?.seq === 'number'
            ? raw.seq
            : frame.id !== undefined && /^\d+$/.test(frame.id)
              ? Number(frame.id)
              : null;
        if (seq === null) return;
        const chunk: JobStreamChunk = {
          seq,
          event: typeof raw?.event === 'string' ? raw.event : frame.event,
          data: raw && Object.hasOwn(raw, 'data') ? raw.data : frame.data,
          timestamp: typeof raw?.timestamp === 'number' ? raw.timestamp : Date.now(),
        };
        setState((prev) => ({ ...prev, chunks: mergeChunks(prev.chunks, [chunk]) }));
      };

      try {
        await streamEvents(
          streamUrl,
          onFrame,
          controller.signal,
          45_000,
          lastSeq > 0 ? String(lastSeq) : undefined,
          { headers, target: target.baseUrl }
        );
        if (!controller.signal.aborted) {
          setState((prev) => ({ ...prev, streaming: false }));
        }
      } catch (caught) {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          streaming: false,
          error: caught instanceof Error ? caught.message : String(caught),
        }));
      }
    };

    void run();
    return () => {
      controller.abort();
      if (abortRef.current === controller) abortRef.current = null;
    };
  }, [jobId, open, reloadNonce, scopeKey, setState]);

  const combinedText = useMemo(() => formatChunkText(state.chunks), [state.chunks]);
  const allStrings = useMemo(
    () => state.chunks.length > 0 && state.chunks.every((c) => typeof c.data === 'string'),
    [state.chunks]
  );

  return (
    <Card>
      <CardHeader
        title={`Job stream${open && state.chunks.length > 0 ? ` (${state.chunks.length})` : ''}`}
        action={
          open ? (
            <div className="flex items-center gap-2">
              {state.streaming && (
                <span className="font-mono text-[0.714rem] text-success">Live SSE</span>
              )}
              {state.closed && state.chunks.length > 0 && (
                <span className="font-mono text-[0.714rem] text-faint">
                  Stream finished{state.doneState ? ` (${state.doneState})` : ''}
                </span>
              )}
              {combinedText && <CopyButton value={combinedText} />}
              {state.streaming ? (
                <Button size="sm" variant="ghost" onClick={stopLive}>
                  Stop
                </Button>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setReloadNonce((n) => n + 1)}>
                  Refresh
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  stopLive();
                  setOpen(false);
                }}
              >
                Hide
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
              Load stream
            </Button>
          )
        }
      />
      {!open ? (
        <p className="text-xs text-faint">
          Inspect buffered chunks or follow live job.stream() output.
        </p>
      ) : (
        <>
          {state.error && <p className="mb-2 text-xs text-danger">Stream error: {state.error}</p>}
          {state.truncated && (
            <p className="mb-2 text-xs text-warning">
              Earlier chunks rolled out of the broker ring buffer (capped at 1,024 chunks / 2 MiB
              per job).
            </p>
          )}
          {!state.loaded ? (
            <p className="text-xs text-faint">Checking stream buffer…</p>
          ) : state.chunks.length === 0 ? (
            <p className="text-xs text-faint">
              {state.streaming
                ? 'Listening for live job.stream() chunks…'
                : 'No stream chunks recorded for this job.'}
            </p>
          ) : allStrings ? (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 font-mono text-xs text-fg">
              {combinedText}
            </pre>
          ) : (
            <ol className="max-h-64 space-y-1.5 overflow-auto">
              {state.chunks.map((chunk) => (
                <li
                  key={chunk.seq}
                  className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-xs"
                >
                  <div className="mb-1 flex items-center justify-between text-[0.714rem] text-faint">
                    <span>
                      #{chunk.seq} · {chunk.event}
                    </span>
                    <span>{formatDateTime(chunk.timestamp)}</span>
                  </div>
                  <pre className="overflow-auto whitespace-pre-wrap text-fg">
                    {typeof chunk.data === 'string'
                      ? chunk.data
                      : JSON.stringify(chunk.data, null, 2)}
                  </pre>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Card>
  );
}
