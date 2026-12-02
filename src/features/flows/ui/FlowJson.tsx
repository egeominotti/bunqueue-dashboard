import { memo, useMemo } from 'react';

export const FlowJson = memo(function FlowJson({ value }: { value: unknown }) {
  const formatted = useMemo(() => JSON.stringify(value, null, 2), [value]);
  return (
    <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-bg p-3 font-mono text-xs text-muted">
      {formatted}
    </pre>
  );
});
