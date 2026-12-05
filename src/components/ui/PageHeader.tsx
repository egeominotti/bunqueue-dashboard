import type { ReactNode } from 'react';
import { StatusDot } from './StatusBadge';

export function PageHeader({
  title,
  description,
  live,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  live?: boolean;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line pb-2.5">
      <div className="flex min-w-0 items-center gap-2">
        {back}
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h1 className="text-base font-bold tracking-tight text-fg sm:text-lg">{title}</h1>
            {live && <StatusDot label="Live" tone="green" />}
            {description && (
              <p className="hidden truncate text-[0.786rem] text-faint xl:block">{description}</p>
            )}
          </div>
          {description && (
            <p className="mt-0.5 text-[0.786rem] text-faint xl:hidden">{description}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  );
}
