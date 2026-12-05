import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'default' | 'ghost' | 'accent' | 'danger' | 'warning' | 'success';
type Size = 'sm' | 'md';

const variants: Record<Variant, string> = {
  default:
    'border border-line-strong bg-surface text-fg hover:border-line-cyan hover:bg-surface-active hover:text-cyan',
  ghost: 'border border-transparent text-muted hover:border-line hover:bg-surface-2 hover:text-fg',
  accent: 'bg-accent text-accent-fg hover:opacity-90 border border-transparent font-bold',
  danger: 'border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20 hover:border-danger',
  warning:
    'border border-warning/40 bg-warning/10 text-warning hover:bg-warning/20 hover:border-warning',
  success:
    'border border-success/40 bg-success/10 text-success hover:bg-success/20 hover:border-success',
};

const sizes: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-[0.786rem] gap-1.5',
  md: 'h-8 px-3 text-xs gap-1.5',
};

export function Button({
  children,
  variant = 'default',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex items-center justify-center rounded-md font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-45',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Square icon-only button for row actions. */
export function IconButton({
  children,
  className,
  variant = 'ghost',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; children: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-md transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-45',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
