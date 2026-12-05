import type { InputHTMLAttributes, RefObject } from 'react';
import { cn } from '@/lib/cn';
import { IconClose } from './icons';

export interface SearchInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange'
> {
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  clearLabel?: string;
  showIcon?: boolean;
  wrapperClassName?: string;
}

/**
 * Terminal `/filter` input: `/` prompt prefix, inline `×` clear button, and
 * Escape-to-clear keyboard ergonomics.
 */
export function SearchInput({
  value,
  onChange,
  inputRef,
  clearLabel = 'Clear filter',
  showIcon = true,
  wrapperClassName,
  className,
  onKeyDown,
  ...rest
}: SearchInputProps) {
  return (
    <div className={cn('relative', wrapperClassName)}>
      {showIcon && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-cyan"
        >
          /
        </span>
      )}
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.preventDefault();
            onChange('');
          }
          onKeyDown?.(event);
        }}
        className={cn(
          'h-8 w-full rounded-md border border-line bg-bg text-xs text-fg placeholder:text-faint transition-colors',
          'hover:border-line-strong focus-visible:border-line-cyan focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          showIcon ? 'pl-6' : 'pl-2.5',
          value ? 'pr-7' : 'pr-2.5',
          className
        )}
        {...rest}
      />
      {value && (
        <button
          type="button"
          aria-label={clearLabel}
          title={clearLabel}
          onClick={() => {
            onChange('');
            inputRef?.current?.focus();
          }}
          className="absolute right-1 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-faint transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <IconClose className="size-3.5" />
        </button>
      )}
    </div>
  );
}
