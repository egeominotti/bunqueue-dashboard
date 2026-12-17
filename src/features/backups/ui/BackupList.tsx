import { memo, useCallback, useState } from 'react';
import { Pagination } from '@/components/ui/Pagination';
import type { BackupItem } from '../application/BackupRepository';

export const BACKUP_PAGE_SIZE = 25;

export const BackupList = memo(function BackupList({
  rows,
  canRestore,
  busy,
  onRestore,
  scopeKey = '',
  state = 'ready',
}: {
  rows: BackupItem[];
  /** `loading` before the first listing, `failed` when it errored: neither is an empty bucket. */
  state?: 'loading' | 'failed' | 'ready';
  canRestore: boolean;
  busy: boolean;
  onRestore: (key: string) => void;
  scopeKey?: string;
}) {
  const [pageState, setPageState] = useState({ scope: scopeKey, page: 0 });
  const page = pageState.scope === scopeKey ? pageState.page : 0;
  const pageCount = Math.max(1, Math.ceil(rows.length / BACKUP_PAGE_SIZE));
  const clampedPage = Math.min(page, pageCount - 1);
  const setPage = useCallback(
    (next: number) => setPageState({ scope: scopeKey, page: next }),
    [scopeKey]
  );

  if (!rows.length) {
    const message =
      state === 'loading'
        ? 'Loading backup objects…'
        : state === 'failed'
          ? 'Backup objects could not be listed; see the error above.'
          : 'No backup objects returned.';
    return <p className="px-4 py-8 text-center text-sm text-muted">{message}</p>;
  }

  const start = clampedPage * BACKUP_PAGE_SIZE;
  const visible = rows.slice(start, start + BACKUP_PAGE_SIZE);

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-line text-[0.714rem] uppercase tracking-wider text-faint">
            <tr>
              <th className="px-4 py-2 font-medium">Object key</th>
              <th className="px-4 py-2 font-medium">Size</th>
              <th className="px-4 py-2 font-medium">Created</th>
              <th className="px-4 py-2 text-right font-medium">Restore</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.map((row) => (
              <tr key={row.key}>
                <td className="max-w-md truncate px-4 py-3 font-mono text-fg" title={row.key}>
                  {row.key}
                </td>
                <td className="px-4 py-3 text-muted">{row.size}</td>
                <td className="px-4 py-3 text-muted">{row.date}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    disabled={!canRestore || busy}
                    title={
                      canRestore ? 'Restore this backup' : 'Stop the managed server before restore'
                    }
                    onClick={() => onRestore(row.key)}
                    className="rounded-md border border-danger/40 px-2.5 py-1.5 text-danger disabled:opacity-35"
                  >
                    Restore
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        page={clampedPage}
        pageSize={BACKUP_PAGE_SIZE}
        total={rows.length}
        onPageChange={setPage}
        label="backups"
        className="border-t border-line px-4 py-3 mt-0"
      />
    </div>
  );
});
