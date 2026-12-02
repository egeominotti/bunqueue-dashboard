import type { InputHTMLAttributes, RefObject } from 'react';
import { cn } from '@/lib/cn';
import { IconClose, IconSearch } from './icons';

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
 * Clearable filter input with standardized focus ring, optional search icon,
 * inline `×` clear button, and Escape-to-clear keyboard ergonomics.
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
        <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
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
          'h-9 w-full rounded-lg border border-line bg-surface text-sm text-fg placeholder:text-faint transition-colors',
          'focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          showIcon ? 'pl-9' : 'pl-3',
          value ? 'pr-8' : 'pr-3',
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
          className="absolute right-1.5 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-faint transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <IconClose className="size-3.5" />
        </button>
      )}
    </div>
  );
}
