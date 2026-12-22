import { memo } from 'react';
import { Link } from 'react-router';
import { useAlertRuntimeStore } from '@/components/dashboard/stores/alertRuntimeStore';
import { IconArrowRight, IconCheck, IconDlq } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import type { AttentionItem } from './attention';

/** The first thing on the Overview: is all well, and if not, what to do about it. */
export const OverviewStatus = memo(function OverviewStatus({
  items,
  summary,
}: {
  items: readonly AttentionItem[];
  summary: string;
}) {
  const firing = useAlertRuntimeStore((s) => s.breaching.length);
  const all: readonly AttentionItem[] = firing
    ? [
        ...items,
        {
          text: `${formatNumber(firing)} of your alerts ${firing === 1 ? 'is' : 'are'} firing`,
          to: '/alerts',
        },
      ]
    : items;
  const critical = all.some((item) => item.critical);
  const tone = all.length === 0 ? 'text-success' : critical ? 'text-danger' : 'text-warning';
  const Icon = all.length === 0 ? IconCheck : IconDlq;

  return (
    <section
      aria-label="Status"
      className={cn(
        'mb-3.5 overflow-hidden rounded-xl border bg-surface',
        all.length === 0 ? 'border-line' : critical ? 'border-danger/50' : 'border-warning/45'
      )}
    >
      <div className="flex items-center gap-3 px-3.5 py-3">
        <Icon className={cn('size-6 shrink-0', tone)} />
        <div className="min-w-0">
          <p role="status" className="text-lg font-semibold leading-tight text-fg">
            {all.length === 0
              ? 'Everything is working'
              : `${all.length} thing${all.length === 1 ? ' needs' : 's need'} attention`}
          </p>
          <p className="mt-0.5 text-sm text-muted">{summary}</p>
        </div>
      </div>
      {all.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {all.map((item) => (
            <li key={item.to + item.text}>
              <Link
                to={item.to}
                className="group flex min-h-11 items-center gap-3 px-3.5 py-2 text-sm text-fg transition-colors hover:bg-surface-2/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mx-2 size-2 shrink-0 rounded-full',
                    item.critical ? 'bg-danger' : 'bg-warning'
                  )}
                />
                <span className="min-w-0 flex-1 wrap-anywhere">{item.text}</span>
                <IconArrowRight className="size-4 shrink-0 text-faint group-hover:text-cyan" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});
