'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

/**
 * Общие детали сценария расчёта.
 *
 * Каждый шаг устроен одинаково: слева вопрос, справа инструмент. Постоянство
 * этой рамки и делает семь экранов одним продуктом, а не набором форм.
 */

/* --------------------------------------------------------------- индекс шага */

/**
 * Номер и название шага над заголовком. На узком экране скрыт: там ровно то же
 * самое стоит строкой выше, в полосе прогресса, и повтор выглядит ошибкой.
 */
export function StepIndex({ children }: { children: ReactNode }) {
  return <span className="type-index hidden text-green-700 md:block">{children}</span>;
}

/* --------------------------------------------------------------- вопрос шага */

export function Ask({
  index,
  question,
  children,
  className,
}: {
  index: string;
  question: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col', className)}>
      <StepIndex>{index}</StepIndex>
      <h2 className="type-chapter text-graphite-900 md:mt-3">{question}</h2>
      {children && (
        <div className="type-body mt-4 max-w-[46ch] leading-relaxed text-graphite-600">
          {children}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ величина */

/**
 * Число, которое доезжает до нового значения от прежнего, а не от нуля.
 *
 * Пересчёт при вводе — главная обратная связь калькулятора: пользователь должен
 * видеть, что его правка что-то изменила, и в какую сторону. Скачок числа этого
 * не показывает, счёт от нуля выглядит перезагрузкой.
 */
export function Live({
  value,
  digits = 0,
  duration = 520,
  className,
}: {
  value: number;
  digits?: number;
  duration?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);
  const frameRef = useRef(0);

  useEffect(() => {
    if (reduced) {
      setShown(value);
      fromRef.current = value;
      return;
    }

    const from = fromRef.current;
    const delta = value - from;
    if (Math.abs(delta) < 10 ** -(digits + 2)) {
      setShown(value);
      fromRef.current = value;
      return;
    }

    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + delta * eased;
      setShown(current);
      fromRef.current = current;
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
      else fromRef.current = value;
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [value, digits, duration, reduced]);

  return (
    <span className={className}>
      {shown.toLocaleString('ru-RU', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })}
    </span>
  );
}

/* ------------------------------------------------------------- строка данных */

export function Row({
  term,
  value,
  note,
  accent,
}: {
  term: string;
  value: ReactNode;
  note?: ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-[var(--rule)] py-3 last:border-0 sm:gap-6">
      <dt className="type-body text-graphite-600">{term}</dt>
      {/* Само значение не переносится никогда, пояснение под ним — переносится:
          на узком экране длинная сноска иначе выталкивает страницу вбок. */}
      <dd className="min-w-0 text-right">
        <span
          className={cn(
            'numeric block text-[0.9375rem] whitespace-nowrap',
            accent ? 'text-green-700' : 'text-graphite-900',
          )}
        >
          {value}
        </span>
        {note && <span className="type-small block text-graphite-500">{note}</span>}
      </dd>
    </div>
  );
}

/* ------------------------------------------------------------------- плашка */

/** Заголовок рабочей области: подпись слева, значение справа. */
export function ToolHead({
  label,
  children,
  className,
}: {
  label: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-[var(--rule)] px-5 py-3.5',
        className,
      )}
    >
      <span className="type-index text-graphite-500">{label}</span>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------ появление шага */

/**
 * Переход между шагами. Уходящий экран не анимируется: при быстром переключении
 * он остаётся смонтированным до конца анимации и перекрывает новый.
 */
export function StepShell({
  step,
  direction,
  children,
}: {
  step: number;
  direction: number;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      key={step}
      initial={{ opacity: 0, x: direction * 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
