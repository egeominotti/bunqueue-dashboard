import { useEffect, useMemo, useRef, useState } from 'react';
import { mayRestoreModalFocus } from '@/components/dashboard/stores/globalModalStore';
import { CopyButton } from '@/components/ui/CopyButton';
import { IconClose } from '@/components/ui/icons';
import { bq } from '@/lib/bq';
import { pretty } from './dbUtils';

/* ------------------------------- row detail -------------------------------- */

const DIALOG_FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const EMPTY_FULL: Record<string, unknown> = {};
const EMPTY_ERRORS: Record<string, string> = {};

export function RowDetailDrawer({
  table,
  columns,
  row,
  rowid,
  truncated,
  onClose,
}: {
  table: string;
  columns: string[];
  row: unknown[];
  rowid: number | string | null;
  truncated: boolean[];
  onClose: () => void;
}) {
  // Stable key of the truncated columns in this immutable row selection.
  const truncatedKey = JSON.stringify(columns.filter((_, i) => truncated[i]));
  const rowScope = `${table}\u0000${String(rowid ?? '')}\u0000${truncatedKey}`;
  // Full values for cells the grid truncated, lazy-fetched by rowid.
  const [cellState, setCellState] = useState<{
    scope: string;
    full: Record<string, unknown>;
    loadErrors: Record<string, string>;
  }>({ scope: rowScope, full: EMPTY_FULL, loadErrors: EMPTY_ERRORS });
  const full = cellState.scope === rowScope ? cellState.full : EMPTY_FULL;
  const loadErrors = cellState.scope === rowScope ? cellState.loadErrors : EMPTY_ERRORS;
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const invoker = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusables = () =>
      panel
        ? Array.from(panel.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE)).filter(
            (element) => element.getAttribute('aria-hidden') !== 'true'
          )
        : [];
    const focusInside = (last = false) => {
      const candidates = focusables();
      (last ? candidates.at(-1) : candidates[0])?.focus();
      if (candidates.length === 0) panel?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const candidates = focusables();
      if (candidates.length === 0) {
        event.preventDefault();
        panel?.focus();
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      const first = candidates[0];
      const last = candidates[candidates.length - 1];
      if (event.shiftKey && (active === first || !active || !panel?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !active || !panel?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (panel && !panel.contains(event.target as Node)) focusInside();
    };

    closeRef.current?.focus();
    if (document.activeElement !== closeRef.current) panel?.focus();
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      if (mayRestoreModalFocus('database-row') && invoker?.isConnected) invoker.focus();
    };
  }, []);

  useEffect(() => {
    const cols = JSON.parse(truncatedKey) as string[];
    if (rowid == null || cols.length === 0) return;
    const controller = new AbortController();
    void Promise.all(
      cols.map(async (col) => {
        try {
          const r = await bq.db.cell(table, rowid, col, controller.signal);
          if (!r || typeof r !== 'object' || !Object.hasOwn(r, 'value')) {
            throw new Error('Malformed full-cell response.');
          }
          if (!controller.signal.aborted) {
            setCellState((prev) => {
              const base =
                prev.scope === rowScope
                  ? prev
                  : { scope: rowScope, full: EMPTY_FULL, loadErrors: EMPTY_ERRORS };
              return { ...base, full: { ...base.full, [col]: r.value } };
            });
          }
        } catch (error) {
          if (!controller.signal.aborted) {
            const message = error instanceof Error ? error.message : String(error);
            setCellState((prev) => {
              const base =
                prev.scope === rowScope
                  ? prev
                  : { scope: rowScope, full: EMPTY_FULL, loadErrors: EMPTY_ERRORS };
              return { ...base, loadErrors: { ...base.loadErrors, [col]: message.slice(0, 300) } };
            });
          }
        }
      })
    );
    return () => controller.abort();
  }, [table, rowid, truncatedKey, rowScope]);

  const formattedEntries = useMemo(
    () =>
      columns.map((c, i) => {
        const loaded = Object.hasOwn(full, c);
        const value = loaded ? full[c] : row[i];
        const text = pretty(value);
        return { c, i, loaded, value, text, multiline: text.includes('\n') || text.length > 80 };
      }),
    [columns, full, row]
  );

  return (
    <>
      <button
        type="button"
        aria-label="Close row detail"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/50"
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${table} row ${rowid ?? 'detail'}`}
        tabIndex={-1}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-line bg-surface shadow-xl focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-mono text-sm text-fg">{table} · row detail</h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <IconClose className="size-4" />
          </button>
        </div>
        <div className="flex-1 overscroll-contain overflow-y-auto p-5">
          <dl className="flex flex-col gap-4">
            {formattedEntries.map(({ c, i, loaded, value, text, multiline }) => (
              <div key={c}>
                <dt className="mb-1 flex items-center gap-1.5 text-[0.786rem] uppercase tracking-wider text-faint">
                  {c}
                  {value != null && <CopyButton value={String(value)} />}
                  {truncated[i] &&
                    !loaded &&
                    // WITHOUT ROWID tables have no key to lazy-fetch the full
                    // value by, so no request is ever issued for it.
                    (rowid == null ? (
                      <span className="normal-case text-warning">
                        (truncated — full value unavailable: this table has no rowid to fetch it by)
                      </span>
                    ) : Object.hasOwn(loadErrors, c) ? (
                      <span role="alert" className="normal-case text-danger">
                        (full value unavailable — {loadErrors[c]})
                      </span>
                    ) : (
                      <span className="text-warning">(loading full value…)</span>
                    ))}
                </dt>
                <dd>
                  {value == null ? (
                    <span className="italic text-faint">NULL</span>
                  ) : multiline ? (
                    <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-2 p-3 font-mono text-xs text-muted">
                      {text}
                    </pre>
                  ) : (
                    <span className="break-words font-mono text-sm text-fg">{text}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </aside>
    </>
  );
}
