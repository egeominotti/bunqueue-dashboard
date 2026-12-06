import type { ServerLogLine } from '@/lib/bqTypes';
import { type DisplayTimeZone, getDisplayTimeZone, zonedFormatter } from '@/lib/displayTimeZone';
import { stripAnsi } from '@/lib/format';

export const STREAMS = ['all', 'stdout', 'stderr', 'sys'] as const;
export type StreamFilter = (typeof STREAMS)[number];

export const LOG_WINDOW_STEP = 200;
const MAX_LINE_CACHE = 4000;

export interface CachedLogLine {
  seq: number;
  ts: number;
  stream: ServerLogLine['stream'];
  rawLine: string;
  line: string;
  lower: string;
  time: string;
  zone: DisplayTimeZone;
}

const timeFormatter = zonedFormatter(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export const formatLogClock = (ts: number): string => {
  if (!Number.isFinite(ts)) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  const ms = Math.abs(Math.trunc(ts)) % 1000;
  return `${timeFormatter().format(d)}.${String(ms).padStart(3, '0')}`;
};

const lineCache = new Map<number, CachedLogLine>();

export function prepareLogLine(entry: ServerLogLine): CachedLogLine {
  const cached = lineCache.get(entry.seq);
  if (
    cached &&
    cached.ts === entry.ts &&
    cached.stream === entry.stream &&
    cached.rawLine === entry.line &&
    cached.zone === getDisplayTimeZone()
  ) {
    return cached;
  }
  const line = entry.line.includes('\u001b') ? stripAnsi(entry.line) : entry.line;
  const record: CachedLogLine = {
    seq: entry.seq,
    ts: entry.ts,
    stream: entry.stream,
    rawLine: entry.line,
    line,
    lower: line.toLowerCase(),
    time: formatLogClock(entry.ts),
    zone: getDisplayTimeZone(),
  };
  if (lineCache.size >= MAX_LINE_CACHE) {
    const oldest = lineCache.keys().next().value;
    if (oldest !== undefined) lineCache.delete(oldest);
  }
  lineCache.set(entry.seq, record);
  return record;
}

export function buildLogText(rows: readonly CachedLogLine[], showTimes: boolean): string {
  return rows.map((l) => (showTimes ? `${l.time} [${l.stream}] ${l.line}` : l.line)).join('\n');
}

export const toneFor = (stream: ServerLogLine['stream']): string =>
  stream === 'stderr' ? 'text-danger/90' : stream === 'sys' ? 'text-accent/80' : 'text-muted';

export function downloadProcessLogs(content: string, timestamp = Date.now()): void {
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `bunqueue-logs-${timestamp}.log`;
  try {
    // Firefox ignores programmatic clicks on detached download anchors.
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    // Keep the blob alive through the browser's download dispatch task.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
