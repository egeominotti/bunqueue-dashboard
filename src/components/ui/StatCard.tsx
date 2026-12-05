import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';

export type StatTone = 'default' | 'green' | 'red' | 'blue' | 'amber' | 'accent' | 'cyan';

const toneClass: Record<StatTone, string> = {
  default: 'text-fg',
  green: 'text-success',
  red: 'text-danger',
  blue: 'text-blue-400 light:text-blue-700',
  amber: 'text-warning',
  accent: 'text-accent',
  cyan: 'text-cyan',
};

export function StatCard({
  label,
  value,
  tone = 'default',
  hint,
  compact,
  to,
}: {
  label: string;
  value: ReactNode;
  tone?: StatTone;
  hint?: ReactNode;
  compact?: boolean;
  to?: string;
}) {
  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[0.714rem] font-semibold uppercase tracking-wider text-faint">
          {label}
        </span>
        {to && (
          <span
            aria-hidden="true"
            className="text-[0.714rem] text-faint transition-colors group-hover:text-cyan"
          >
            ▸
          </span>
        )}
      </div>
      <div
        className={cn(
          'mt-1 font-bold tracking-tight tnum',
          compact ? 'text-lg' : 'text-xl sm:text-2xl',
          toneClass[tone]
        )}
      >
        {value}
      </div>
      {hint != null && <div className="mt-0.5 truncate text-[0.714rem] text-faint">{hint}</div>}
    </>
  );
  const baseClass = cn(
    'rounded-[5px] border border-line bg-surface',
    compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
  );
  if (to) {
    return (
      <Link
        to={to}
        className={cn(
          baseClass,
          'group block transition-colors hover:border-line-cyan hover:bg-surface-active/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan'
        )}
      >
        {content}
      </Link>
    );
  }
  return <div className={baseClass}>{content}</div>;
}
