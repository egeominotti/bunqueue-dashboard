/**
 * Small, dependency-free file-export helpers. Additive: extracts the Blob +
 * object-URL download pattern that Database.tsx / RunHistory.tsx / ProcessLogs.tsx
 * each rolled by hand, so the operator-facing pages (Jobs, DLQ, Job Inspector)
 * can offer one-click JSON/CSV export without duplicating it again.
 *
 * All functions are no-ops outside a browser (guarded for tests / SSR).
 */

const downloadMimeTypes = new Set([
  'application/octet-stream',
  'application/json',
  'application/yaml',
  'application/yaml;charset=utf-8',
  'text/csv',
  'text/csv;charset=utf-8',
  'text/plain',
  'text/plain;charset=utf-8',
]);

/** Trigger a browser download of `content` as a file named `filename`. */
export function downloadFile(
  filename: string,
  content: BlobPart,
  mime = 'application/octet-stream'
) {
  if (typeof document === 'undefined') return;
  const requestedType = mime.trim().toLowerCase();
  const type = downloadMimeTypes.has(requestedType) ? requestedType : 'application/octet-stream';
  // Rewrap even Blob inputs: preserve bytes without inheriting an active content type.
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Small exports revoke on the next tick; larger exports wait longer so slower
  // browsers (Safari/Firefox) finish handing off multi-MB blobs before revocation.
  const revokeDelayMs = blob.size > 64 * 1024 ? 10_000 : 0;
  setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
}

/** Pretty-print `data` and download it as `<filename>` (‘.json’ appended if missing). */
export function downloadJson(filename: string, data: unknown) {
  const name = filename.endsWith('.json') ? filename : `${filename}.json`;
  const text = JSON.stringify(data, null, 2) ?? 'null';
  downloadFile(name, text, 'application/json');
}

function safeJsonCell(value: object): string {
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return String(value);
  }
}

/**
 * RFC-4180-style CSV cell escaping: quote when the value holds a comma, quote, or
 * newline. Text cells (strings/serialized objects) that begin with a spreadsheet
 * formula trigger (`= + - @`, optional leading whitespace/control prefix, or tab/CR/LF)
 * are prefixed with `'` so spreadsheets won't execute attacker-influenced content.
 * Numbers/bigints/booleans are never prefixed, preserving numeric columns.
 */
function csvCell(value: unknown): string {
  if (value == null) return '';
  const isText =
    typeof value !== 'number' && typeof value !== 'boolean' && typeof value !== 'bigint';
  let s =
    typeof value === 'object'
      ? safeJsonCell(value)
      : String(value as string | number | bigint | boolean);
  if (isText && (/^[\t\r\n]/.test(s) || /^\s*[=+\-@]/.test(s))) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Serialize an array of records to CSV. `columns` fixes the column order (and
 * limits which keys are emitted); when omitted, the union of keys across every
 * row is used, in first-seen order.
 */
export function toCsv(
  rows: ReadonlyArray<Record<string, unknown>>,
  columns?: readonly string[]
): string {
  const cols =
    columns ??
    (() => {
      const seen: string[] = [];
      const set = new Set<string>();
      for (const row of rows) {
        for (const k of Object.keys(row)) {
          if (!set.has(k)) {
            set.add(k);
            seen.push(k);
          }
        }
      }
      return seen;
    })();
  const header = cols.map(csvCell).join(',');
  const body = rows
    .map((row) => cols.map((c) => csvCell(Object.hasOwn(row, c) ? row[c] : undefined)).join(','))
    .join('\n');
  // Test the record count, not the joined string: a single row whose cells all
  // serialize to '' produces an empty body that is NOT "no rows" — dropping it
  // would silently lose a record.
  return rows.length ? `${header}\n${body}` : header;
}

/** Serialize `rows` to CSV and download them as `<filename>` (‘.csv’ appended if missing). */
export function downloadCsv(
  filename: string,
  rows: ReadonlyArray<Record<string, unknown>>,
  columns?: readonly string[]
) {
  const name = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  downloadFile(name, toCsv(rows, columns), 'text/csv;charset=utf-8');
}
