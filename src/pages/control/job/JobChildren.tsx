import { useEffect, useMemo, useRef, useState } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { bq } from '@/lib/bq';

export function JobChildren({ jobId }: { jobId: string }) {
  const connKey = useConnectionStore(
    (s) => `${s.activeProfileId}\u0000${s.baseUrl}\u0000${s.token}`
  );
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [values, setValues] = useState<unknown>(undefined);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const genRef = useRef(0);

  useEffect(() => {
    void connKey;
    genRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setLoaded(false);
    setLoading(false);
    setValues(undefined);
    setError(null);
    return () => {
      genRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [jobId, connKey]);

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
          <Button size="sm" variant="ghost" onClick={toggle}>
            {open ? 'Hide' : 'Show'}
          </Button>
        }
      />
      {!open ? (
        <p className="text-xs text-faint">Resolved return values from this flow job's children.</p>
      ) : loading ? (
        <p className="text-xs text-faint">Loading child values…</p>
      ) : error ? (
        <p className="text-xs text-danger">{error}</p>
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
