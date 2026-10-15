'use client';

import { useId } from 'react';
import type { ComponentProps, ReactNode } from 'react';

import { cn } from '@/lib/cn';

/**
 * Поля ввода построены на волосяной границе, а не на заливке: в интерфейсе,
 * где фон — тёплая бумага, серая «плашка» инпута выглядит инородно. При фокусе
 * граница темнеет до зелёной и снизу прочерчивается двухпиксельная линия —
 * тот же архитектурный жест, что и линейки в секциях.
 */

const CONTROL =
  'w-full h-12 bg-paper-0 border border-[var(--rule)] rounded-[var(--radius-md)] px-3.5 '
  + 'text-[0.9375rem] text-graphite-800 placeholder:text-graphite-400 '
  + 'transition-[border-color,box-shadow] duration-200 '
  + 'hover:border-[var(--rule-strong)] '
  + 'focus:border-green-600 focus:outline-none focus:shadow-[inset_0_-2px_0_0_var(--color-green-600)] '
  + 'disabled:opacity-50 disabled:bg-paper-100';

const INVALID = 'border-critical focus:border-critical focus:shadow-[inset_0_-2px_0_0_#b4453c]';

interface ShellProps {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string, describedBy: string | undefined) => ReactNode;
  className?: string;
}

export function Field({ label, hint, error, children, className }: ShellProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {label && (
        <label htmlFor={id} className="type-index text-graphite-400">
          {label}
        </label>
      )}
      {children(id, describedBy)}
      {error ? (
        <p id={errorId} className="type-small text-critical">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="type-small leading-relaxed text-graphite-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function TextInput({
  label,
  hint,
  error,
  className,
  ...props
}: { label?: string; hint?: ReactNode; error?: string | null } & ComponentProps<'input'>) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(id, describedBy) => (
        <input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={Boolean(error)}
          className={cn(CONTROL, error && INVALID)}
          {...props}
        />
      )}
    </Field>
  );
}

/** Числовое поле: моноширинные цифры, выравнивание вправо, единица внутри поля. */
export function NumberInput({
  label,
  hint,
  error,
  suffix,
  className,
  ...props
}: {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  suffix?: string;
} & ComponentProps<'input'>) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(id, describedBy) => (
        <div className="relative">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            aria-describedby={describedBy}
            aria-invalid={Boolean(error)}
            className={cn(CONTROL, 'numeric pr-14 text-right', error && INVALID)}
            {...props}
          />
          {suffix && (
            <span className="type-small pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-graphite-400">
              {suffix}
            </span>
          )}
        </div>
      )}
    </Field>
  );
}

export function SelectInput({
  label,
  hint,
  error,
  children,
  className,
  ...props
}: {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
} & ComponentProps<'select'>) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(id, describedBy) => (
        <div className="relative">
          <select
            id={id}
            aria-describedby={describedBy}
            className={cn(CONTROL, 'cursor-pointer appearance-none pr-10')}
            {...props}
          >
            {children}
          </select>
          <svg
            className="pointer-events-none absolute top-1/2 right-3.5 h-3.5 w-3.5 -translate-y-1/2 text-graphite-400"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            aria-hidden
          >
            <path d="M3.5 5.5 7 9l3.5-3.5" strokeLinecap="square" />
          </svg>
        </div>
      )}
    </Field>
  );
}

/** Переключатель: прямоугольный, с квадратной ручкой — в духе остального UI. */
export function Toggle({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('flex cursor-pointer items-center gap-3', className)}>
      <span
        className={cn(
          'relative h-6 w-11 rounded-[var(--radius-sm)] transition-colors duration-250',
          checked ? 'bg-green-600' : 'bg-graphite-200',
        )}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="sr-only"
        />
        <span
          className={cn(
            'absolute top-1 h-4 w-4 rounded-[2px] bg-paper-0 transition-transform duration-250 ease-[var(--ease-swift)]',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </span>
      <span className="type-body text-graphite-700">{label}</span>
    </label>
  );
}
