'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/cn';
import { DAYS_IN_MONTH } from '@/lib/consumption';
import { MONTHS_FULL, MONTHS_SHORT, num } from '@/lib/format';

/**
 * Годовой профиль потребления.
 *
 * Столбцы можно тянуть — это и есть ввод, а не иллюстрация к нему. Готовых
 * редактируемых диаграмм в Recharts нет, поэтому этот график собран вручную:
 * Recharts остаётся там, где он и нужен — на итоговых графиках выработки.
 *
 * Единица высоты — суточный расход месяца, а не сумма за месяц: иначе февраль
 * выглядит экономнее января просто потому, что в нём на три дня меньше.
 */

interface Props {
  /** Расход по месяцам, кВт·ч. */
  monthly: number[];
  onChange?: (index: number, value: number) => void;
  selected?: number | null;
  onSelect?: (index: number) => void;
  height?: number;
  /** Подсветить месяц, по которому считается станция. */
  designMonth?: number | null;
  className?: string;
}

const MIN_STEP = 5;

/**
 * Потолок шкалы — с запасом чуть выше пика, без округления до «круглого».
 * Округление вверх до десятков или сотен на малых значениях удваивает шкалу,
 * и столбцы прижимаются к нижней трети поля. Делений с подписями здесь нет,
 * поэтому круглая величина ничего не даёт, а запас нужен: за него тянут вверх.
 */
function ceiling(peak: number): number {
  return Math.max(0.5, peak * 1.3);
}

export function YearProfile({
  monthly,
  onChange,
  selected = null,
  onSelect,
  height = 208,
  designMonth = null,
  className,
}: Props) {
  const plotRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ index: number; scale: number } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const editable = Boolean(onChange);
  const daily = monthly.map((value, index) => value / DAYS_IN_MONTH[index]);
  const peak = Math.max(...daily, 0.1);
  const scaleMax = dragRef.current?.scale ?? ceiling(peak);

  const valueFromPointer = useCallback((clientY: number, scale: number): number => {
    const plot = plotRef.current;
    if (!plot) return 0;
    const rect = plot.getBoundingClientRect();
    const ratio = 1 - (clientY - rect.top) / rect.height;
    return Math.max(0, Math.min(1, ratio)) * scale;
  }, []);

  const commit = useCallback(
    (index: number, dailyValue: number) => {
      if (!onChange) return;
      onChange(index, dailyValue * DAYS_IN_MONTH[index]);
    },
    [onChange],
  );

  useEffect(() => {
    if (dragging === null) return;

    const move = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      commit(drag.index, valueFromPointer(event.clientY, drag.scale));
    };
    const end = () => {
      dragRef.current = null;
      setDragging(null);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [dragging, commit, valueFromPointer]);

  const startDrag = (index: number) => (event: React.PointerEvent) => {
    onSelect?.(index);
    if (!editable) return;
    event.preventDefault();
    // Шкала замораживается на время перетаскивания: иначе столбец «убегает»
    // от курсора, потому что от его же роста меняется масштаб всего графика.
    const scale = ceiling(peak);
    dragRef.current = { index, scale };
    setDragging(index);
    commit(index, valueFromPointer(event.clientY, scale));
  };

  const onKeyDown = (index: number) => (event: React.KeyboardEvent) => {
    if (!editable) return;
    const step = event.shiftKey ? MIN_STEP * 4 : MIN_STEP;
    const deltas: Record<string, number> = {
      ArrowUp: step,
      ArrowRight: step,
      ArrowDown: -step,
      ArrowLeft: -step,
      PageUp: step * 5,
      PageDown: -step * 5,
    };
    const delta = deltas[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    onSelect?.(index);
    onChange?.(index, Math.max(0, monthly[index] + delta));
  };

  return (
    <div className={cn('select-none', className)}>
      <div
        ref={plotRef}
        className="relative flex items-end gap-[2px] sm:gap-1"
        style={{ height }}
      >
        {/* горизонтали — миллиметровка, по которой читаются высоты */}
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {[0.25, 0.5, 0.75, 1].map((fraction) => (
            <span
              key={fraction}
              className="absolute right-0 left-0 border-t border-[var(--rule-faint)]"
              style={{ bottom: `${fraction * 100}%` }}
            />
          ))}
          {/* верхняя линия подписана: без неё высота столбца ни с чем не соотносится */}
          <span className="type-index absolute top-0 right-0 pt-1 text-graphite-400">
            {num(scaleMax, scaleMax < 10 ? 1 : 0)} кВт·ч/сут
          </span>
        </div>

        {monthly.map((value, index) => {
          const ratio = Math.min(1, daily[index] / scaleMax);
          const isSelected = selected === index;
          const isDesign = designMonth === index + 1;

          return (
            <div
              key={index}
              className="relative flex h-full flex-1 items-end"
              onPointerDown={startDrag(index)}
            >
              <div
                role={editable ? 'slider' : undefined}
                tabIndex={editable ? 0 : undefined}
                aria-label={editable ? MONTHS_FULL[index] : undefined}
                aria-valuemin={editable ? 0 : undefined}
                aria-valuemax={editable ? Math.round(scaleMax * DAYS_IN_MONTH[index]) : undefined}
                aria-valuenow={editable ? Math.round(value) : undefined}
                aria-valuetext={editable ? `${num(value)} кВт·ч` : undefined}
                onKeyDown={onKeyDown(index)}
                className={cn(
                  'w-full rounded-t-[2px] transition-[background-color,box-shadow] duration-150',
                  editable && 'cursor-ns-resize focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600',
                  isSelected
                    ? 'bg-green-600'
                    : isDesign
                      ? 'bg-amber-500'
                      : editable
                        ? 'bg-green-400 hover:bg-green-500'
                        : 'bg-cyan-400',
                  dragging === index && 'bg-green-700',
                )}
                style={{ height: `${Math.max(2, ratio * 100)}%` }}
              />
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex gap-[2px] sm:gap-1">
        {MONTHS_SHORT.map((month, index) => (
          <span
            key={month}
            className={cn(
              'type-index flex-1 text-center text-[0.5625rem] tracking-[0.04em] transition-colors',
              selected === index ? 'text-graphite-900' : 'text-graphite-500',
            )}
          >
            {month}
          </span>
        ))}
      </div>
    </div>
  );
}
