import { useEffect, useState } from 'react';
import { formatDateTime, formatRelativeTime } from '@/lib/format';

/**
 * "Since" for a breach that keeps counting while the breach list is unchanged.
 * The alert engine skips store updates when nothing changed, so the cell needs
 * its own clock or it stays frozen at the value of the first render.
 */
export function BreachSince({ at, intervalMs = 5_000 }: { at: number; intervalMs?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return <span title={formatDateTime(at)}>{formatRelativeTime(at, now)}</span>;
}
