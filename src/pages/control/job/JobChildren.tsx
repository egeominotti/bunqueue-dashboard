import { useEffect, useMemo, useRef } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { bq } from '@/lib/bq';
import { useScopedState } from '@/lib/useScopedState';

export function JobChildren({ jobId }: { jobId: string }) {
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const scopeKey = `${jobId}\u0000${connKey}`;
  const [open, setOpen] = useScopedState(scopeKey, false);
  const [loaded, setLoaded] = useScopedState(scopeKey, false);
  const [loading, setLoading] = useScopedState(scopeKey, false);
  const [values, setValues] = useScopedState<unknown>(scopeKey, undefined);
  const [error, setError] = useScopedState<string | null>(scopeKey, null);
  const abortRef = useRef<AbortController | null>(null);
  const genRef = useRef(0);

  useEffect(() => {
    genRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    return () => {
      genRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [scopeKey]);

  const load = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const gen = ++genRef.current;
    setLoading(true);
    setError(null);
    try {
      const r = await bq.jobChildren(jobId, controller.signal);
      if (gen !== genRef.current || controller.signal.aborted) return;
      setValues(r.data?.values);
      setLoaded(true);
    } catch (e) {
      if (gen !== genRef.current || controller.signal.aborted) return;
      setError((e as Error).message);
    } finally {
      if (gen === genRef.current) {
        if (abortRef.current === controller) abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !loaded && !loading) void load();
  };

  const count =
    values && typeof values === 'object'
      ? Array.isArray(values)
        ? values.length
        : Object.keys(values as Record<string, unknown>).length
      : 0;
  const serialized = useMemo(
    () => (count > 0 ? JSON.stringify(values, null, 2) : ''),
    [count, values]
  );

  return (
    <Card>
      <CardHeader
        title="Child values"
        action={
          <div className="flex items-center gap-2">
            {open && !loading && (
              <Button size="sm" variant="ghost" onClick={() => void load()}>
                Refresh
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={toggle}>
              {open ? 'Hide' : 'Show'}
            </Button>
          </div>
        }
      />
      {!open ? (
        <p className="text-xs text-faint">Resolved return values from this flow job's children.</p>
      ) : loading ? (
        <p className="text-xs text-faint">Loading child values…</p>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-danger">{error}</p>
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : count === 0 ? (
        <p className="text-xs text-faint">No child values available.</p>
      ) : (
        <pre className="max-h-64 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-xs text-muted">
          {serialized}
        </pre>
      )}
    </Card>
  );
}
