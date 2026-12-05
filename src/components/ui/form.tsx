import {
  cloneElement,
  type InputHTMLAttributes,
  isValidElement,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  useId,
} from 'react';
import { cn } from '@/lib/cn';

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      className="text-[0.714rem] font-semibold uppercase tracking-wider text-faint"
    >
      {children}
    </label>
  );
}

export function Field({
  label,
  hint,
  htmlFor: explicitHtmlFor,
  children,
}: {
  label: string;
  hint?: ReactNode;
  /** Required when `children` is a compound control rather than one Input/Select. */
  htmlFor?: string;
  children: ReactNode;
}) {
  const autoId = useId();
  let control: ReactNode = children;
  let htmlFor = explicitHtmlFor;
  if (!explicitHtmlFor && isValidElement(children)) {
    const el = children as ReactElement<{ id?: string }>;
    const labellableControl =
      (typeof el.type === 'string' && ['input', 'select', 'textarea'].includes(el.type)) ||
      el.type === Input ||
      el.type === Select;
    if (labellableControl) {
      htmlFor = el.props.id ?? autoId;
      control = el.props.id ? el : cloneElement(el, { id: autoId });
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={htmlFor}>{label}</Label>
      {control}
      {hint && <p className="text-[0.786rem] leading-relaxed text-faint">{hint}</p>}
    </div>
  );
}

const controlClass =
  'h-8 rounded-md border border-line bg-bg px-2.5 text-xs text-fg placeholder:text-faint ' +
  'transition-colors hover:border-line-strong focus-visible:border-line-cyan focus-visible:outline-2 ' +
  'focus-visible:outline-offset-2 focus-visible:outline-accent';

// `cn` joins classes without resolving conflicts, so a caller's `w-24` would
// lose to the default `w-full` depending on stylesheet order. Only fill the
// row when the caller did not size the control.
const CALLER_WIDTH = /(?:^|\s)(?:[a-z]+:)?w-(?:\d|\[|auto|fit|min|max|px|1\/|2\/|3\/)/;
function defaultWidth(className: string | undefined): string | false {
  return !CALLER_WIDTH.test(className ?? '') && 'w-full';
}

// Inputs hold technical values (ids, commands, ports, paths, cron, JSON), so
// they use the data font; prose stays in the UI font.
export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(controlClass, defaultWidth(className), 'font-mono', className)}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  return (
    <select
      className={cn(controlClass, defaultWidth(className), 'cursor-pointer pr-7', className)}
      {...props}
    >
      {children}
    </select>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-10 items-center rounded-sm border transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        checked ? 'border-line-cyan bg-surface-active' : 'border-line bg-bg',
        disabled && 'opacity-40'
      )}
    >
      <span
        className={cn(
          'inline-block size-3.5 transform rounded-[2px] transition-transform',
          checked ? 'translate-x-5 bg-cyan' : 'translate-x-0.5 bg-faint'
        )}
      />
    </button>
  );
}

/** Segmented control (filter tabs like All / Waiting / Active / …). */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled,
  label = 'View options',
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
  /** Accessible name for this mutually exclusive group. */
  label?: string;
}) {
  return (
    <fieldset className="inline-flex flex-wrap items-center gap-0.5 rounded-md border border-line bg-bg p-0.5">
      <legend className="sr-only">{label}</legend>
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          aria-pressed={value === opt}
          disabled={disabled}
          onClick={() => onChange(opt)}
          className={cn(
            'rounded-sm border px-2 py-0.5 text-[0.786rem] font-medium capitalize transition-colors',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            value === opt
              ? 'border-line-cyan bg-surface-active font-semibold text-cyan'
              : 'border-transparent text-muted hover:text-fg',
            disabled && 'opacity-40'
          )}
        >
          {opt}
        </button>
      ))}
    </fieldset>
  );
}
