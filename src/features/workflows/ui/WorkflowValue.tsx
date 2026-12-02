import { memo, type ReactNode, useMemo } from 'react';
import { Card } from '@/components/ui/Card';
import { cn } from '@/lib/cn';

const json = (value: unknown) => JSON.stringify(value, null, 2) ?? 'null';

export function Metric({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <Card className="min-w-0">
      <div className="text-xs font-medium uppercase tracking-wider text-faint">{label}</div>
      <div className={cn('mt-2 tnum text-2xl font-semibold text-fg', tone)}>{value}</div>
    </Card>
  );
}

export const JsonBlock = memo(function JsonBlock({
  value,
  empty = 'None',
}: {
  value: unknown;
  empty?: string;
}) {
  const formatted = useMemo(() => (value === undefined ? null : json(value)), [value]);
  if (formatted === null) return <p className="text-xs text-faint">{empty}</p>;
  return (
    <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-5 text-muted">
      {formatted}
    </pre>
  );
});

export function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-faint">{label}</dt>
      <dd className="mt-0.5 break-words text-muted">{value}</dd>
    </div>
  );
}
