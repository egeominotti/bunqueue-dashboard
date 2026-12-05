import { IconButton } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Toggle } from '@/components/ui/form';
import { IconTrash } from '@/components/ui/icons';
import { SafeLink } from '@/components/ui/SafeLink';
import type { WebhookFull } from '@/lib/bqTypes';
import { formatDateTime, formatNumber, formatRelativeTime } from '@/lib/format';
import { displayWebhookUrl } from './model';

export function WebhooksTable({
  rows,
  optimistic,
  removing,
  onToggle,
  onRemove,
}: {
  rows: WebhookFull[];
  optimistic: Record<string, { value: boolean; intent: symbol }>;
  removing: Set<string>;
  onToggle: (id: string, next: boolean) => void;
  onRemove: (id: string, safeUrl: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-[0.786rem] uppercase tracking-wider text-faint">
            <th className="px-5 py-3 font-medium">URL</th>
            <th className="px-5 py-3 font-medium">Events</th>
            <th className="px-5 py-3 font-medium">Queue</th>
            <th className="px-5 py-3 text-right font-medium">Success / Fail</th>
            <th className="px-5 py-3 text-right font-medium">Last</th>
            <th className="px-5 py-3 font-medium">Enabled</th>
            <th className="w-12 px-5 py-3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((w) => {
            const safeUrl = displayWebhookUrl(w.url);
            const checked = optimistic[w.id]?.value ?? w.enabled;
            return (
              <tr
                key={w.id}
                className="border-b border-line last:border-0 align-top hover:bg-surface-2/40"
              >
                <td title={safeUrl} className="max-w-xs px-5 py-3 font-mono text-xs text-fg">
                  <div className="flex items-center gap-1">
                    <span className="truncate">{safeUrl}</span>
                    <CopyButton value={safeUrl} />
                  </div>
                </td>
                <td className="px-5 py-3">
                  <div className="flex flex-wrap gap-1">
                    {w.events.map((event) => (
                      <span
                        key={event}
                        className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[0.786rem] text-muted"
                      >
                        {event}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-5 py-3 font-mono text-xs text-muted">
                  {w.queue ? (
                    <SafeLink
                      to={`/queues/${encodeURIComponent(w.queue)}`}
                      className="rounded text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {w.queue}
                    </SafeLink>
                  ) : (
                    'all'
                  )}
                </td>
                <td className="px-5 py-3 text-right tnum text-muted">
                  <span className="text-success">{formatNumber(w.successCount)}</span>
                  {' / '}
                  <span className={w.failureCount ? 'text-danger' : ''}>
                    {formatNumber(w.failureCount)}
                  </span>
                </td>
                <td
                  className="px-5 py-3 text-right text-faint"
                  title={formatDateTime(w.lastTriggered)}
                >
                  {formatRelativeTime(w.lastTriggered)}
                </td>
                <td className="px-5 py-3">
                  <Toggle
                    checked={checked}
                    disabled={removing.has(w.id)}
                    label={`${checked ? 'Disable' : 'Enable'} webhook`}
                    onChange={(value) => onToggle(w.id, value)}
                  />
                </td>
                <td className="px-5 py-3 text-right">
                  <IconButton
                    aria-label="Remove webhook"
                    disabled={removing.has(w.id)}
                    onClick={() => onRemove(w.id, safeUrl)}
                  >
                    <IconTrash className="size-3.5" />
                  </IconButton>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
