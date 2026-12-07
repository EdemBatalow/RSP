'use client';

import { motion, useReducedMotion } from 'framer-motion';

import { cn } from '@/lib/cn';
import { moneyShort, num, panelsWord } from '@/lib/format';
import type { Configuration } from '@/lib/types';

/**
 * Выбор конфигурации и сравнение вариантов.
 *
 * Не четыре одинаковых карточки с прайсом: варианты набраны строками одной
 * таблицы, где каждая колонка — величина, по которой их и сравнивают. Выбранная
 * строка выделена плотной линией слева, рекомендованная помечена отдельно —
 * рекомендация и выбор это разные вещи, и подменять одно другим нельзя.
 *
 * На узком экране таблица разворачивается в карточки: горизонтальная прокрутка
 * сравнения ломает саму задачу — увидеть разницу одним взглядом.
 */

interface Column {
  key: string;
  label: string;
  value: (configuration: Configuration) => string;
  accent?: boolean;
}

const COLUMNS: Column[] = [
  {
    key: 'power',
    label: 'Мощность',
    value: (item) => `${num(item.metrics.array_power_kw, 2)} кВт`,
    accent: true,
  },
  {
    key: 'panels',
    label: 'Модулей',
    value: (item) =>
      `${item.metrics.panel_count} ${panelsWord(item.metrics.panel_count)}`,
  },
  {
    key: 'generation',
    label: 'Выработка',
    value: (item) => `${num(item.metrics.annual_generation_kwh)} кВт·ч`,
  },
  {
    key: 'coverage',
    label: 'Покрытие',
    value: (item) => `${num(item.metrics.coverage_percent, 0)} %`,
  },
  {
    key: 'battery',
    label: 'Накопитель',
    value: (item) =>
      item.metrics.battery_nominal_kwh > 0
        ? `${num(item.metrics.battery_nominal_kwh, 1)} кВт·ч` +
          (item.metrics.battery_sizing === 'hours' && item.metrics.backup_hours != null
            ? ` · ${num(item.metrics.backup_hours, 1)} ч`
            : '')
        : 'нет',
  },
  {
    key: 'price',
    label: 'Комплект',
    value: (item) => moneyShort(item.metrics.total_price),
    accent: true,
  },
];

/** Резервное питание без панелей: сравниваются часы резерва, блок и цена. */
const BACKUP_COLUMNS: Column[] = [
  {
    key: 'power',
    label: 'Резерв',
    value: (item) => `${num(item.metrics.backup_hours ?? 0, 1)} ч`,
    accent: true,
  },
  {
    key: 'modules',
    label: 'Аккумуляторов',
    value: (item) => String(item.metrics.module_count ?? '—'),
  },
  {
    key: 'battery',
    label: 'Накопитель',
    value: (item) => `${num(item.metrics.battery_nominal_kwh, 1)} кВт·ч`,
  },
  {
    key: 'inverter',
    label: 'Инвертор',
    value: (item) => `${num(item.metrics.inverter_power_kw, 1)} кВт`,
  },
  {
    key: 'price',
    label: 'Комплект',
    value: (item) => moneyShort(item.metrics.total_price),
    accent: true,
  },
];

export function ConfigurationSwitch({
  configurations,
  activeKey,
  onChoose,
  busy,
}: {
  configurations: Configuration[];
  activeKey: string | null;
  onChoose: (key: string) => void;
  busy?: boolean;
}) {
  const reduced = useReducedMotion();
  if (configurations.length <= 1) return null;
  const columns = configurations[0].metrics.panel_count === 0 ? BACKUP_COLUMNS : COLUMNS;

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="type-index text-graphite-500">Варианты под этот дом</h3>
        <span className="type-small text-graphite-500">
          Одинаковый дом и одинаковая крыша — разные решения
        </span>
      </div>

      {/* ------------------------------------------------- широкий экран */}
      <div className="mt-4 hidden md:block">
        <div
          className="grid gap-x-4 border-b border-[var(--rule)] pb-2"
          style={{ gridTemplateColumns: `minmax(0,1.6fr) repeat(${columns.length}, minmax(0,1fr))` }}
        >
          <span className="type-index text-graphite-400">Конфигурация</span>
          {columns.map((column) => (
            <span key={column.key} className="type-index text-right text-graphite-400">
              {column.label}
            </span>
          ))}
        </div>

        {configurations.map((item) => {
          const active = item.key === activeKey;
          return (
            <button
              key={item.key}
              type="button"
              disabled={busy}
              onClick={() => onChoose(item.key)}
              aria-pressed={active}
              className={cn(
                'relative grid w-full items-baseline gap-x-4 border-b border-[var(--rule)] py-4 pl-4 text-left transition-colors duration-200',
                active ? 'bg-green-50/70' : 'hover:bg-paper-100',
                busy && 'opacity-60',
              )}
              style={{
                gridTemplateColumns: `minmax(0,1.6fr) repeat(${columns.length}, minmax(0,1fr))`,
              }}
            >
              {active && (
                <motion.span
                  layoutId="config-marker"
                  className="absolute top-0 bottom-0 left-0 w-0.5 bg-green-600"
                  transition={
                    reduced ? { duration: 0 } : { duration: 0.32, ease: [0.16, 1, 0.3, 1] }
                  }
                  aria-hidden
                />
              )}
              <span className="min-w-0">
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span
                    className={cn(
                      'text-[0.9375rem] font-medium',
                      active ? 'text-graphite-900' : 'text-graphite-700',
                    )}
                  >
                    {item.title}
                  </span>
                  {item.recommended && (
                    <span className="type-index text-green-700">рекомендуем</span>
                  )}
                </span>
                <span className="type-small mt-1 block max-w-[42ch] leading-snug text-graphite-500">
                  {item.summary}
                </span>
              </span>

              {columns.map((column) => (
                <span
                  key={column.key}
                  className={cn(
                    'numeric text-right text-[0.9375rem] whitespace-nowrap',
                    column.accent
                      ? active
                        ? 'text-green-700'
                        : 'text-graphite-900'
                      : 'text-graphite-600',
                  )}
                >
                  {column.value(item)}
                </span>
              ))}
            </button>
          );
        })}
      </div>

      {/* -------------------------------------------------- узкий экран */}
      <ul className="mt-4 flex flex-col gap-3 md:hidden">
        {configurations.map((item) => {
          const active = item.key === activeKey;
          return (
            <li key={item.key}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onChoose(item.key)}
                aria-pressed={active}
                className={cn(
                  'w-full border p-4 text-left transition-colors',
                  active
                    ? 'border-green-600 bg-green-50/70'
                    : 'border-[var(--rule)] bg-paper-0 hover:border-[var(--rule-strong)]',
                )}
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="text-[0.9375rem] font-medium text-graphite-900">
                    {item.title}
                  </span>
                  {item.recommended && (
                    <span className="type-index text-green-700">рекомендуем</span>
                  )}
                </div>
                <p className="type-small mt-1.5 leading-snug text-graphite-600">{item.summary}</p>

                <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-3 border-t border-[var(--rule)] pt-3">
                  {columns.map((column) => (
                    <div key={column.key}>
                      <dt className="type-index text-graphite-500">{column.label}</dt>
                      <dd
                        className={cn(
                          'numeric mt-1 text-[0.875rem]',
                          column.accent ? 'text-green-700' : 'text-graphite-800',
                        )}
                      >
                        {column.value(item)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
