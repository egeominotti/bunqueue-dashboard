export interface JobLogLine {
  time: number | null;
  level: string | null;
  message: string;
}

const LEVEL_TONE: Record<string, string> = {
  error: 'text-danger',
  warn: 'text-warning',
  warning: 'text-warning',
  info: 'text-cyan',
  debug: 'text-faint',
};

/** Tailwind tone for a log level badge; unknown levels stay neutral. */
export function logLevelTone(level: string | null): string {
  return (level && LEVEL_TONE[level.toLowerCase()]) || 'text-muted';
}

/**
 * Bunqueue stores structured entries `{ timestamp, level, message }`. Show them
 * as readable lines and fall back to JSON for any other shape.
 */
export function toJobLogLine(entry: unknown): JobLogLine {
  if (typeof entry === 'string') return { time: null, level: null, message: entry };
  if (
    entry &&
    typeof entry === 'object' &&
    typeof (entry as { message?: unknown }).message === 'string'
  ) {
    const { timestamp, level, message } = entry as {
      timestamp?: unknown;
      level?: unknown;
      message: string;
    };
    return {
      time: typeof timestamp === 'number' && Number.isFinite(timestamp) ? timestamp : null,
      level: typeof level === 'string' && level ? level : null,
      message,
    };
  }
  return { time: null, level: null, message: JSON.stringify(entry) ?? String(entry) };
}
