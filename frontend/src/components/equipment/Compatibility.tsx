'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Check, X } from 'lucide-react';

import { cn } from '@/lib/cn';
import type { CompatibilityCheck } from '@/lib/types';

/**
 * Проверки собираемости комплекта.
 *
 * Смысл блока в том, что позиции подобраны не по отдельности: инвертор принимает
 * именно этот массив, блок собран под именно эту шину. Поэтому важен не сам
 * значок, а пояснение рядом — цифра, из которой видно, с каким запасом сходится.
 *
 * Индикация спокойная: тонкая засечка на полях, а не крупная зелёная галочка у
 * каждой строки. Внимание должно доставаться тому, что не сошлось.
 */

const TONES = {
  ok: {
    icon: Check,
    dot: 'text-green-600',
    label: 'text-graphite-700',
    rule: 'border-[var(--rule)]',
  },
  warn: {
    icon: AlertTriangle,
    dot: 'text-amber-600',
    label: 'text-graphite-900',
    rule: 'border-amber-300',
  },
  fail: {
    icon: X,
    dot: 'text-critical',
    label: 'text-graphite-900',
    rule: 'border-critical/40',
  },
} as const;

export function Compatibility({
  checks,
  className,
}: {
  checks: CompatibilityCheck[];
  className?: string;
}) {
  const reduced = useReducedMotion();
  if (checks.length === 0) return null;

  const problems = checks.filter((check) => check.level !== 'ok').length;

  return (
    <section className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="type-index text-graphite-500">Совместимость</h3>
        <span className="type-small text-graphite-500">
          {problems === 0
            ? 'все узлы сходятся'
            : `${problems} ${problems === 1 ? 'замечание' : 'замечания'}`}
        </span>
      </div>

      <ul className="mt-3">
        {checks.map((check, index) => {
          const tone = TONES[check.level];
          const Icon = tone.icon;

          return (
            <motion.li
              key={check.key}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={
                reduced
                  ? { duration: 0 }
                  : { duration: 0.34, delay: index * 0.045, ease: [0.16, 1, 0.3, 1] }
              }
              className={cn('grid gap-x-4 gap-y-1 border-t py-2.5', tone.rule)}
              /*
               * Пояснение — не подпись справа, а вторая колонка с собственной
               * шириной: без неё длинная строка «76 батарей: 4 последовательно
               * × 19 параллельно…» наезжала на название проверки. На узком
               * экране колонки складываются в две строки.
               */
              style={{ gridTemplateColumns: 'auto minmax(0,1fr)' }}
            >
              <Icon size={13} className={cn('relative top-1 row-span-2', tone.dot)} />
              <span className={cn('type-body min-w-0', tone.label)}>{check.label}</span>
              <span className="type-small col-start-2 text-graphite-500">{check.detail}</span>
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}
