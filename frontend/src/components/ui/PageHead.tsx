'use client';

import type { ReactNode } from 'react';

import { LineReveal, Rise } from '@/components/motion/Reveal';

/**
 * Шапка продуктовой страницы. Тот же приём, что и у глав лендинга: индекс,
 * линейка, редакционный заголовок — так приложение и сайт читаются как одно
 * издание, а не как разные продукты.
 */
export function PageHead({
  index,
  label,
  title,
  description,
  actions,
}: {
  index: string;
  label: string;
  title: ReactNode[];
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="border-t border-graphite-800 pt-5">
      <div className="flex items-baseline gap-4">
        <span className="type-index text-green-700">{index}</span>
        <span className="type-index text-graphite-400">{label}</span>
      </div>

      <div className="mt-5 flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div>
          <LineReveal as="h1" className="type-chapter text-graphite-900" lines={title} />
          {description && (
            <Rise delay={0.14}>
              <p className="type-body measure mt-4 text-graphite-500">{description}</p>
            </Rise>
          )}
        </div>

        {actions && (
          <Rise delay={0.2}>
            <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>
          </Rise>
        )}
      </div>
    </header>
  );
}
