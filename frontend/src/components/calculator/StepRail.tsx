'use client';

import { motion, useReducedMotion } from 'framer-motion';

import { cn } from '@/lib/cn';
import { STEP_EQUIPMENT, STEP_RESULT } from '@/store/calculator';

/**
 * Оглавление сценария.
 *
 * Не «кружочки с галочками»: шаги набраны как содержание издания — индекс,
 * название, волосяная линейка сверху. Пройденное помечается зелёной линейкой,
 * текущее несёт плотную линию, которая переезжает между позициями.
 *
 * Шагов восемь, но цель — шестой: на нём заканчивается расчёт. Комплектация и
 * готовый проект отделены промежутком и приглушены, пока результата нет, —
 * обещание «шесть шагов до результата» должно оставаться правдой.
 */

export interface StepMeta {
  number: number;
  label: string;
  /** Что человек делает на этом шаге — одна строка для узкого экрана. */
  task: string;
}

export const STEPS: readonly StepMeta[] = [
  { number: 1, label: 'Потребление', task: 'Сколько энергии нужно дому' },
  { number: 2, label: 'Дом', task: 'Где он стоит и как подключён' },
  { number: 3, label: 'Солнце', task: 'Сколько солнца ловит скат' },
  { number: 4, label: 'Крыша', task: 'Куда встанут модули' },
  { number: 5, label: 'Система', task: 'Автономность и накопитель' },
  { number: 6, label: 'Результат', task: 'Станция целиком' },
  { number: 7, label: 'Оборудование', task: 'Конкретные модели из каталога' },
  { number: 8, label: 'Проект', task: 'Готовая станция и предложение' },
] as const;

export function StepRail({
  current,
  maxStep,
  hasResult,
  onSelect,
  skipped = [],
}: {
  current: number;
  maxStep: number;
  hasResult: boolean;
  onSelect: (step: number) => void;
  /** Шаги, которые для этой системы не нужны: у резервного питания нет солнца и крыши. */
  skipped?: number[];
}) {
  const reduced = useReducedMotion();
  const active = STEPS.find((step) => step.number === current) ?? STEPS[0];
  const progress = Math.min(1, (current - 1) / (STEP_RESULT - 1));

  return (
    <nav aria-label="Шаги расчёта">
      {/* ---------------------------------------------------- узкий экран */}
      <div className="md:hidden">
        <div className="flex items-baseline justify-between gap-4">
          <span className="type-index text-green-700">
            {String(active.number).padStart(2, '0')} · {active.label}
          </span>
          <span className="type-index text-graphite-500">
            {current > STEP_RESULT ? 'после расчёта' : `${current} из ${STEP_RESULT}`}
          </span>
        </div>
        <div className="mt-3 h-px w-full bg-[var(--rule)]">
          <motion.div
            className="h-px origin-left bg-green-600"
            initial={false}
            animate={{ scaleX: current > STEP_RESULT ? 1 : progress }}
            style={{ width: '100%' }}
            transition={reduced ? { duration: 0 } : { duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>
        <p className="type-small mt-2.5 text-graphite-600">{active.task}</p>
      </div>

      {/* --------------------------------------------------- широкий экран */}
      <ol className="hidden gap-x-5 md:grid md:grid-cols-[repeat(6,minmax(0,1fr))_auto_auto]">
        {STEPS.map((step) => {
          const isActive = step.number === current;
          const done = step.number < current;
          const isSkipped = skipped.includes(step.number);
          const reachable =
            !isSkipped && step.number <= maxStep && (step.number < STEP_EQUIPMENT || hasResult);
          const afterResult = step.number === STEP_EQUIPMENT;
          const goal = step.number === STEP_RESULT;

          return (
            <li
              key={step.number}
              className={cn(
                'relative',
                afterResult && 'md:ml-6 md:border-l md:border-[var(--rule)] md:pl-6',
              )}
            >
              <button
                type="button"
                disabled={!reachable}
                onClick={() => reachable && onSelect(step.number)}
                aria-current={isActive ? 'step' : undefined}
                className={cn(
                  'group flex w-full flex-col gap-2 border-t pt-3 text-left transition-colors duration-300',
                  isActive
                    ? 'border-graphite-800'
                    : done
                      ? 'border-green-400'
                      : 'border-[var(--rule)]',
                  !reachable && 'cursor-default',
                )}
              >
                <span
                  className={cn(
                    'type-index transition-colors duration-300',
                    isActive ? 'text-green-700' : done ? 'text-green-600' : 'text-graphite-400',
                  )}
                >
                  {String(step.number).padStart(2, '0')}
                </span>
                <span
                  className={cn(
                    'text-[0.875rem] whitespace-nowrap transition-colors duration-300',
                    isActive
                      ? 'font-medium text-graphite-900'
                      : reachable
                        ? 'text-graphite-600 group-hover:text-graphite-900'
                        : 'text-graphite-400',
                    goal && !isActive && 'font-medium',
                    isSkipped && 'line-through decoration-graphite-300',
                  )}
                  title={isSkipped ? 'Не нужен: система без солнечных панелей' : undefined}
                >
                  {step.label}
                </span>
              </button>

              {isActive && (
                <motion.span
                  layoutId="rail-active"
                  className="absolute -top-px right-0 left-0 h-0.5 bg-green-600"
                  transition={
                    reduced ? { duration: 0 } : { duration: 0.4, ease: [0.16, 1, 0.3, 1] }
                  }
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
