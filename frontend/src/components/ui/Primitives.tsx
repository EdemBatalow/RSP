'use client';

import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

/* ------------------------------------------------------------- Заголовок главы */

/**
 * Шапка секции: индекс главы, волосяная линейка на всю ширину и заголовок.
 * Один и тот же приём на всех секциях — он и создаёт ощущение единого издания.
 */
export function ChapterHead({
  index,
  label,
  children,
  className,
}: {
  index: string;
  label: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('rule-top pt-5', className)}>
      <div className="flex items-baseline gap-4">
        <span className="type-index text-green-700">{index}</span>
        <span className="type-index text-graphite-400">{label}</span>
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------- Метка */

export function Tag({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'green' | 'cyan' | 'amber' | 'critical';
  className?: string;
}) {
  const tones = {
    neutral: 'border-[var(--rule)] text-graphite-500 bg-paper-0',
    green: 'border-green-200 text-green-800 bg-green-50',
    cyan: 'border-cyan-200 text-cyan-800 bg-cyan-50',
    amber: 'border-amber-200 text-amber-700 bg-amber-100/60',
    critical: 'border-critical/25 text-critical bg-critical/5',
  } as const;

  return (
    <span
      className={cn(
        'type-index inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border px-2 py-1',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ---------------------------------------------------------------- Сообщение */

/**
 * Предупреждение оформлено вертикальной линейкой слева, а не заливкой во всю
 * ширину: так оно читается как редакционная сноска и не спорит с бумагой.
 */
export function Note({
  level = 'info',
  children,
  className,
}: {
  level?: 'info' | 'warning' | 'danger' | 'ok';
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    info: 'border-cyan-400 bg-cyan-50/60',
    warning: 'border-amber-500 bg-amber-100/40',
    danger: 'border-critical bg-critical/4',
    ok: 'border-green-500 bg-green-50',
  } as const;

  return (
    <div
      className={cn(
        'type-body border-l-2 py-3 pr-4 pl-4 leading-relaxed text-graphite-700',
        tones[level],
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ Спиннер */

export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={cn('h-4 w-4 animate-spin', className)}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
    >
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.5" />
      <path
        d="M14.5 8A6.5 6.5 0 0 0 8 1.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* -------------------------------------------------------------- Сегменты */

/**
 * Переключатель без «таблетки»: активный пункт помечается подчёркиванием,
 * которое переезжает между позициями. Меньше визуального шума, чем у заливки.
 */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  className,
  ariaLabel,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('flex gap-6 border-b border-[var(--rule)]', className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative -mb-px pb-3 text-[0.875rem] font-medium transition-colors duration-200',
              active ? 'text-graphite-900' : 'text-graphite-400 hover:text-graphite-700',
            )}
          >
            {option.label}
            {active && (
              <motion.span
                layoutId={`segmented-${ariaLabel ?? 'group'}`}
                className="absolute right-0 -bottom-px left-0 h-0.5 bg-green-600"
                transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------ Выбор карточками */

/**
 * Крупный выбор из вариантов. Вместо набора одинаковых скруглённых карточек —
 * строки, разделённые линейками; выбранная помечается зелёной линией слева.
 */
export function OptionRows<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: Array<{ value: T; label: string; hint?: string }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('divide-y divide-[var(--rule)] border-y border-[var(--rule)]', className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'group relative flex w-full items-start gap-4 py-4 pr-4 pl-5 text-left transition-colors duration-200',
              active ? 'bg-green-50/70' : 'hover:bg-paper-200/60',
            )}
          >
            <span
              className={cn(
                'absolute top-0 bottom-0 left-0 w-0.5 origin-top transition-transform duration-300 ease-[var(--ease-reveal)]',
                active ? 'scale-y-100 bg-green-600' : 'scale-y-0 bg-graphite-300',
              )}
              aria-hidden
            />
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  'block text-[0.9375rem] font-medium',
                  active ? 'text-graphite-900' : 'text-graphite-700',
                )}
              >
                {option.label}
              </span>
              {option.hint && (
                <span className="type-small mt-1 block leading-relaxed text-graphite-500">
                  {option.hint}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------- Показатель */

/**
 * Число с единицей. Крупный вариант набирается редакционной гарнитурой —
 * так цифра работает как композиционный элемент, а не как строка таблицы.
 */
export function Figure({
  value,
  unit,
  label,
  size = 'md',
  tone = 'ink',
  className,
}: {
  value: ReactNode;
  unit?: string;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'ink' | 'green' | 'cyan' | 'muted';
  className?: string;
}) {
  const sizes = {
    sm: 'numeric text-[1.375rem] leading-none',
    md: 'type-figure-sm',
    lg: 'type-figure',
  } as const;

  const tones = {
    ink: 'text-graphite-900',
    green: 'text-green-700',
    cyan: 'text-cyan-700',
    muted: 'text-graphite-400',
  } as const;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {label && <div className="type-index text-graphite-400">{label}</div>}
      <div className={cn('flex items-baseline gap-2', sizes[size], tones[tone])}>
        <span>{value}</span>
        {unit && (
          <span className="type-small font-normal tracking-normal text-graphite-400">{unit}</span>
        )}
      </div>
    </div>
  );
}
