import { memo, useEffect } from 'react';
import { type Toast, useToastStore } from '@/components/dashboard/stores/toastStore';
import { cn } from '@/lib/cn';
import { IconClose } from './icons';

const LEVEL_STYLES: Record<Toast['level'], { bar: string; title: string; border: string }> = {
  success: { bar: 'bg-success', title: 'text-success', border: 'border-success/40' },
  error: { bar: 'bg-danger', title: 'text-danger', border: 'border-danger/45' },
  info: { bar: 'bg-cyan', title: 'text-cyan', border: 'border-line-cyan' },
};

const ToastCard = memo(function ToastCard({
  toast,
  dismiss,
}: {
  toast: Toast;
  dismiss: (id: number) => void;
}) {
  useEffect(() => {
    const t = window.setTimeout(() => dismiss(toast.id), toast.ttlMs);
    return () => window.clearTimeout(t);
  }, [toast.id, toast.ttlMs, dismiss]);

  const style = LEVEL_STYLES[toast.level];
  return (
    <div
      className={cn(
        'pointer-events-auto flex w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border bg-surface',
        style.border
      )}
    >
      <span className={cn('w-1 shrink-0', style.bar)} aria-hidden="true" />
      <div className="flex min-w-0 flex-1 items-start gap-2.5 px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className={cn('text-xs font-semibold', style.title)}>{toast.title}</div>
          {toast.detail && (
            <div className="mt-0.5 break-words text-[0.786rem] text-muted">{toast.detail}</div>
          )}
        </div>
        <button
          type="button"
          onClick={() => dismiss(toast.id)}
          aria-label="Dismiss notification"
          className="-mr-1 shrink-0 rounded-sm p-0.5 text-faint hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <IconClose className="size-3.5" />
        </button>
      </div>
    </div>
  );
});

export const Toaster = memo(function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  return (
    <section
      className="pointer-events-none fixed bottom-9 right-4 z-[60] flex flex-col gap-2"
      aria-label="Notifications"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} dismiss={dismiss} />
      ))}
    </section>
  );
});
