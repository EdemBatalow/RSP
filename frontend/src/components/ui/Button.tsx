'use client';

import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

import { cn } from '@/lib/cn';

/**
 * Кнопки почти прямоугольные: радиус 4px. Скруглённые «пилюли» в этой системе
 * не используются — форму держат прямые углы и волосяные границы.
 *
 * Микровзаимодействие одно у всех вариантов: при наведении меняется фон,
 * при нажатии кнопка опускается на пиксель. Никакого масштабирования.
 */

type Variant = 'solid' | 'outline' | 'ghost' | 'ink' | 'quiet';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  solid:
    'bg-green-600 text-paper-0 hover:bg-green-700 active:bg-green-800 '
    + 'shadow-[0_1px_2px_rgba(23,32,28,0.10)]',
  outline:
    'bg-transparent text-graphite-800 border border-[var(--rule-strong)] '
    + 'hover:border-graphite-800 hover:bg-graphite-800 hover:text-paper-0',
  ink: 'bg-graphite-800 text-paper-100 hover:bg-graphite-900',
  ghost: 'bg-transparent text-graphite-600 hover:text-graphite-900 hover:bg-paper-200',
  quiet:
    'bg-paper-0 text-graphite-800 border border-[var(--rule)] hover:border-[var(--rule-strong)] '
    + 'hover:bg-paper-50',
};

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-[0.8125rem]',
  md: 'h-11 px-5 text-[0.875rem]',
  lg: 'h-13 px-7 text-[0.9375rem]',
};

const BASE =
  'group/btn relative inline-flex items-center justify-center gap-2.5 rounded-[var(--radius-md)] '
  + 'font-medium tracking-[-0.005em] whitespace-nowrap select-none '
  + 'transition-[background-color,border-color,color,transform] duration-200 ease-[var(--ease-swift)] '
  + 'active:translate-y-px disabled:pointer-events-none disabled:opacity-40';

interface CommonProps {
  variant?: Variant;
  size?: Size;
  full?: boolean;
  children: ReactNode;
  className?: string;
}

export function Button({
  variant = 'solid',
  size = 'md',
  full,
  className,
  children,
  ...props
}: CommonProps & ComponentProps<'button'>) {
  return (
    <button
      className={cn(BASE, VARIANTS[variant], SIZES[size], full && 'w-full', className)}
      {...props}
    >
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = 'solid',
  size = 'md',
  full,
  className,
  children,
  href,
  ...props
}: CommonProps & ComponentProps<typeof Link>) {
  return (
    <Link
      href={href}
      className={cn(BASE, VARIANTS[variant], SIZES[size], full && 'w-full', className)}
      {...props}
    >
      {children}
    </Link>
  );
}

/**
 * Текстовая ссылка с подчёркиванием, которое прочерчивается при наведении:
 * линия уходит вправо и возвращается слева. Используется там, где полноценная
 * кнопка перегрузила бы композицию.
 */
export function TextLink({
  href,
  children,
  className,
  external,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  external?: boolean;
}) {
  const inner = (
    <span className="relative">
      {children}
      <span
        className="absolute -bottom-0.5 left-0 h-px w-full origin-right scale-x-0 bg-current transition-transform duration-300 ease-[var(--ease-reveal)] group-hover/link:origin-left group-hover/link:scale-x-100"
        aria-hidden
      />
    </span>
  );

  const classes = cn(
    'group/link inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-green-700 transition-colors hover:text-green-800',
    className,
  );

  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={classes}>
        {inner}
      </a>
    );
  }

  return (
    <Link href={href} className={classes}>
      {inner}
    </Link>
  );
}
