import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/form';

interface Row {
  id: number;
  key: string;
  value: string;
}

let nextId = 0;
const rowsFromObj = (o: Record<string, string>): Row[] =>
  Object.entries(o).map(([key, value]) => ({ id: nextId++, key, value }));
const objFromRows = (rows: Row[]): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const r of rows) {
    const k = r.key.trim();
    if (k) o[k] = r.value;
  }
  return o;
};

/**
 * Distinct keys that appear more than once. Deduped on purpose: the warning
 * names each colliding key exactly once and pluralizes on the number of
 * distinct collisions, not on how many extra rows carry them.
 */
export function duplicateKeys(keys: string[]): string[] {
  const trimmed = keys.map((k) => k.trim());
  return [...new Set(trimmed.filter((k, i, a) => k && a.indexOf(k) !== i))];
}

// Common Bunqueue server & PostgreSQL HA env knobs, offered as one-click add buttons.
const PRESETS = [
  'AUTH_TOKENS',
  'LOG_LEVEL',
  'LOG_FORMAT',
  'TRUST_PROXY',
  'TRUST_PROXY_HOPS',
  'TLS_CERT_FILE',
  'TLS_KEY_FILE',
  'METRICS_AUTH',
  'METRICS_MAX_QUEUES',
  'CORS_ALLOW_ORIGIN',
  'TCP_MAX_CONNECTIONS',
  'TCP_AUTH_TIMEOUT_MS',
  'BUNQUEUE_STORAGE_DRIVER',
  'BUNQUEUE_POSTGRES_URL',
  'BUNQUEUE_POSTGRES_NAMESPACE',
  'BUNQUEUE_POSTGRES_POOL_SIZE',
  'BUNQUEUE_POSTGRES_LEASE_DURATION_MS',
  'BUNQUEUE_POSTGRES_STATEMENT_TIMEOUT_MS',
  'BUNQUEUE_POSTGRES_LOCK_TIMEOUT_MS',
  'BUNQUEUE_POSTGRES_IDLE_TRANSACTION_TIMEOUT_MS',
  'BUNQUEUE_POSTGRES_MAX_CONCURRENT_OPERATIONS',
  'BUNQUEUE_POSTGRES_MAX_QUEUED_OPERATIONS',
  'BUNQUEUE_POSTGRES_MAX_SNAPSHOT_JOBS',
  'BUNQUEUE_POSTGRES_MAX_SNAPSHOT_PAYLOAD_BYTES',
  'BUNQUEUE_POSTGRES_POLL_INTERVAL_MS',
  'BUNQUEUE_WORKFLOW_POSTGRES_URL',
  'BUNQUEUE_WORKFLOW_POSTGRES_NAMESPACE',
  'BUNQUEUE_WORKFLOW_MODULE',
  'BUNQUEUE_WORKFLOW_QUEUE_NAME',
  'BUNQUEUE_WORKFLOW_CONCURRENCY',
  'BUNQUEUE_MAX_COMPLETED_JOBS',
  'BUNQUEUE_COMPLETED_RETENTION_MS',
  'BUNQUEUE_MAX_REMOVED_RESULTS',
  'BUNQUEUE_REMOVED_RESULT_RETENTION_MS',
  'SHUTDOWN_TIMEOUT_MS',
  'WORKER_TIMEOUT_MS',
  'LOCK_TIMEOUT_MS',
  'WEBHOOK_MAX_RETRIES',
  'S3_BACKUP_ENABLED',
  'S3_BUCKET',
];

/**
 * Key/value editor for `ServerConfig.extraEnv`. The agent injects these into the
 * bunqueue process's environment on the next start/restart, on top of the
 * HTTP_PORT / TCP_PORT and the selected storage environment it sets.
 */
export function EnvVarsEditor({
  value,
  onChange,
  disabled,
}: {
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  disabled?: boolean;
}) {
  // Seeded once from the parent config; edits flow straight back up via onChange.
  const [rows, setRows] = useState<Row[]>(() => rowsFromObj(value));

  const commit = (next: Row[]) => {
    setRows(next);
    onChange(objFromRows(next));
  };
  const setRow = (id: number, patch: Partial<Row>) =>
    commit(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const addRow = (key = '') => commit([...rows, { id: nextId++, key, value: '' }]);
  const removeRow = (id: number) => commit(rows.filter((r) => r.id !== id));

  const used = new Set(rows.map((r) => r.key.trim()).filter(Boolean));
  const dupes = duplicateKeys(rows.map((r) => r.key));
  // Soft heuristic only — a space/'='/lowercase key is almost always a typo,
  // but nothing here blocks saving (the server accepts any string).
  const suspicious = [
    ...new Set(
      rows.map((r) => r.key.trim()).filter((k) => k && (/[\s=]/.test(k) || /[a-z]/.test(k)))
    ),
  ];

  return (
    <div className="flex flex-col gap-2">
      {rows.length === 0 && (
        <p className="text-xs leading-relaxed text-faint">
          No custom variables. The agent already injects{' '}
          <code className="rounded bg-surface-2 px-1 py-0.5">HTTP_PORT</code>,{' '}
          <code className="rounded bg-surface-2 px-1 py-0.5">TCP_PORT</code>, plus the SQLite data
          path unless PostgreSQL mode is selected.
        </p>
      )}
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-2">
          {/* Widths live on wrappers: Input always carries `w-full`, and cn()
              is a plain joiner (no Tailwind conflict resolution), so a width
              class passed to Input loses to it — the KEY field swallowed the
              row and the value field collapsed to a sliver. */}
          <div className="w-2/5 shrink-0">
            <Input
              id={`env-key-${r.id}`}
              name={`env-key-${r.id}`}
              aria-label={`Variable name${r.key ? ` ${r.key}` : ''}`}
              className="font-mono"
              placeholder="KEY"
              value={r.key}
              disabled={disabled}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setRow(r.id, { key: e.target.value })}
            />
          </div>
          <span className="text-faint">=</span>
          <div className="min-w-0 flex-1">
            <Input
              id={`env-value-${r.id}`}
              name={`env-value-${r.id}`}
              aria-label={`Value for ${r.key || 'variable'}`}
              className="font-mono"
              placeholder="value"
              value={r.value}
              disabled={disabled}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setRow(r.id, { value: e.target.value })}
            />
          </div>
          <button
            type="button"
            aria-label={`Remove ${r.key || 'variable'}`}
            disabled={disabled}
            onClick={() => removeRow(r.id)}
            className="shrink-0 rounded-md px-2 py-1 text-xs text-faint transition-colors hover:text-danger disabled:opacity-40"
          >
            ✕
          </button>
        </div>
      ))}

      {used.has('BUNQUEUE_BROKER_ID') && (
        <p className="text-xs text-warning">
          Kubernetes HA warning: do not share a static <code>BUNQUEUE_BROKER_ID</code> across
          replicas. Leave it unset for automatic per-pod IDs or bind it to{' '}
          <code>metadata.name</code> via the Downward API so PostgreSQL session fencing stays unique
          per pod.
        </p>
      )}

      {dupes.length > 0 && (
        <p className="text-xs text-warning">
          Duplicate key{dupes.length > 1 ? 's' : ''} — the last value wins: {dupes.join(', ')}
        </p>
      )}

      {suspicious.length > 0 && (
        <p className="text-xs text-faint">
          Unusual key{suspicious.length > 1 ? 's' : ''} — env names are usually UPPER_SNAKE_CASE
          with no spaces or "=": {suspicious.join(', ')}. Saved as-is.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => addRow()}>
          + Add variable
        </Button>
        {PRESETS.filter((p) => !used.has(p)).map((p) => (
          <button
            key={p}
            type="button"
            disabled={disabled}
            onClick={() => addRow(p)}
            className="max-w-full rounded-md border border-line bg-surface-2 px-2 py-1 text-left font-mono text-xs text-muted transition-colors wrap-anywhere hover:border-line-strong hover:text-fg disabled:opacity-40"
          >
            + {p}
          </button>
        ))}
      </div>
    </div>
  );
}
