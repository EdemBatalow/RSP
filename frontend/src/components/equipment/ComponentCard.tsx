'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, ChevronDown, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import { ProductImage } from '@/components/equipment/ProductImage';
import type { ProductKind } from '@/components/equipment/ProductImage';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { money, num } from '@/lib/format';

/**
 * Позиция комплекта.
 *
 * На карточке — только то, что нужно, чтобы понять решение: что это, сколько
 * штук, что даёт и почему выбрано. Полный паспорт прячется под раскрытием:
 * человеку, который не собирается менять модель, он не нужен, а тому, кто
 * собирается, он нужен целиком.
 */

export interface Spec {
  term: string;
  value: string;
}

export function ComponentCard({
  kind,
  role,
  name,
  manufacturer,
  imageUrl,
  quantity,
  quantityUnit,
  headline,
  headlineUnit,
  reason,
  specs,
  totalPrice,
  unitPrice,
  productUrl,
  onReplace,
  busy,
}: {
  kind: ProductKind;
  /** Роль в системе: «Солнечные модули», «Инвертор», «Накопитель». */
  role: string;
  name: string;
  manufacturer: string;
  imageUrl: string | null;
  quantity: number;
  quantityUnit: string;
  /** Что эта позиция даёт системе — главное число карточки. */
  headline: string;
  headlineUnit: string;
  reason: string;
  specs: Spec[];
  totalPrice: number;
  unitPrice: number;
  productUrl: string | null;
  onReplace: () => void;
  busy?: boolean;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);

  return (
    <article className="flex h-full flex-col border border-[var(--rule)] bg-paper-0">
      <div className="flex items-start gap-4 border-b border-[var(--rule)] p-4">
        <ProductImage
          kind={kind}
          src={imageUrl}
          alt={name}
          className="h-20 w-20 shrink-0 sm:h-24 sm:w-24"
        />
        <div className="min-w-0 flex-1">
          <div className="type-index text-graphite-500">{role}</div>
          <h3 className="mt-1.5 text-[0.9375rem] leading-snug font-medium text-graphite-900">
            {name}
          </h3>
          <p className="type-small mt-1 text-graphite-500">{manufacturer}</p>
        </div>
      </div>

      <div className="flex items-end justify-between gap-4 border-b border-[var(--rule)] px-4 py-4">
        <div>
          <div className="numeric flex items-baseline gap-1.5">
            <span className="text-[1.5rem] leading-none font-medium text-graphite-900">
              {headline}
            </span>
            <span className="type-small text-graphite-500">{headlineUnit}</span>
          </div>
          <div className="type-small mt-1.5 text-graphite-500">
            {quantity} {quantityUnit} × {money(unitPrice)}
          </div>
        </div>
        <div className="numeric shrink-0 text-right text-[0.9375rem] text-green-700">
          {money(totalPrice)}
        </div>
      </div>

      <p className="type-small px-4 py-3.5 leading-relaxed text-graphite-600">{reason}</p>

      <div className="mt-auto">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="type-index flex w-full items-center justify-between gap-2 border-t border-[var(--rule)] px-4 py-3 text-graphite-500 transition-colors hover:bg-paper-100 hover:text-graphite-800"
        >
          Характеристики
          <ChevronDown
            size={14}
            className={cn('transition-transform duration-250', open && 'rotate-180')}
          />
        </button>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={reduced ? { duration: 0 } : { duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden border-t border-[var(--rule)] bg-paper-50"
            >
              <dl className="px-4 py-3">
                {specs.map((spec) => (
                  <div
                    key={spec.term}
                    className="flex items-baseline justify-between gap-4 border-b border-[var(--rule)] py-2 last:border-0"
                  >
                    <dt className="type-small text-graphite-500">{spec.term}</dt>
                    <dd className="numeric type-small text-right text-graphite-800">
                      {spec.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex items-center gap-1 border-t border-[var(--rule)] p-2">
          <Button variant="quiet" size="sm" className="flex-1" onClick={onReplace} disabled={busy}>
            <RefreshCw size={14} className={cn(busy && 'animate-spin')} />
            Заменить модель
          </Button>
          {productUrl && (
            <a
              href={productUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="type-small flex items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-2 text-graphite-600 transition-colors hover:bg-paper-100 hover:text-graphite-900"
            >
              В каталоге
              <ArrowUpRight size={13} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/** Формат числа с единицей для строки характеристик. */
export function spec(term: string, value: string): Spec {
  return { term, value };
}

export function amount(value: number, digits = 0): string {
  return num(value, digits);
}
