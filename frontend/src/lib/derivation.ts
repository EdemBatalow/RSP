/**
 * Вывод мощности станции — шаг за шагом.
 *
 * «5,4 кВт» само по себе ничего не объясняет. Здесь та же цепочка, по которой
 * идёт расчётное ядро, разложена на звенья: потребление → приход солнца →
 * КПД системы → требуемая мощность → набор модулей → установленная мощность.
 * Каждое звено — реальная величина из ответа сервера, а не пересказ.
 *
 * Слой отделён от компонентов намеренно: показать эту цепочку нужно и в
 * результате, и в сборке расчёта, и в печатной версии — формулы при этом
 * должны оставаться в одном месте.
 */

import { MONTHS_FULL, num, percent } from './format';
import type { CalculationResult } from './types';

export interface DerivationLink {
  key: string;
  /** Что это за величина. */
  label: string;
  value: string;
  unit: string;
  /** Откуда она взялась — одной строкой, человеческим языком. */
  note: string;
  /** Ключевое звено выделяется в композиции. */
  accent?: boolean;
}

export function derivation(result: CalculationResult): DerivationLink[] {
  const { system, consumption, tilt, array } = result;

  if (array.panel_count === 0) return backupDerivation(result);

  const designDaily =
    system.design_month !== null
      ? consumption.monthly_profile_kwh[system.design_month - 1] /
        daysIn(system.design_month - 1)
      : consumption.daily_kwh;

  const lossPercent = (1 - system.performance_ratio) * 100;

  return [
    {
      key: 'load',
      label: 'Потребление',
      value: num(designDaily, 2),
      unit: 'кВт·ч в сутки',
      note:
        system.design_month !== null
          ? `расчёт ведётся по ${MONTHS_FULL[system.design_month - 1]}ю — самому тяжёлому месяцу`
          : `${num(consumption.annual_kwh)} кВт·ч за год, разложенные на 365 дней`,
    },
    {
      key: 'sun',
      label: 'Солнечный ресурс',
      value: num(system.design_insolation, 2),
      unit: 'кВт·ч/м² в сутки',
      note: `плоскость ската под ${num(tilt.used_tilt, 0)}°; за год ${num(tilt.poa_annual_kwh_m2)} кВт·ч/м²`,
    },
    {
      key: 'losses',
      label: 'Потери системы',
      value: percent(lossPercent),
      unit: `PR ${num(system.performance_ratio, 2)}`,
      note: 'нагрев и загрязнение модулей, рассогласование, провода, преобразование',
    },
    {
      key: 'required',
      label: 'Требуемая мощность',
      value: num(array.required_power_kw, 2),
      unit: 'кВт',
      note: `${num(designDaily, 2)} ÷ (${num(system.design_insolation, 2)} × ${num(system.performance_ratio, 2)})`,
    },
    {
      key: 'modules',
      label: 'Набор модулей',
      value: String(array.panel_count),
      unit: `× ${array.panel_power_w} Вт`,
      note: `целое число панелей, поэтому мощность округляется вверх; ${num(array.area_m2, 1)} м² поля`,
    },
    {
      key: 'power',
      label: 'Установленная мощность',
      value: num(array.power_kw, 2),
      unit: 'кВт',
      note: `выработка ${num(result.generation.annual_kwh)} кВт·ч в год`,
      accent: true,
    },
  ];
}

/**
 * Резервное питание без панелей: важные приборы → часы отключения → энергия →
 * номинал с учётом глубины разряда → блок из 1–4 аккумуляторов.
 */
export function backupDerivation(result: CalculationResult): DerivationLink[] {
  const { battery } = result;
  const essentialW = battery.essential_load_w ?? 0;
  const hours = battery.backup_hours ?? 0;
  const required = battery.required_usable_kwh ?? (essentialW / 1000) * hours;
  const bank =
    battery.module_count && battery.module_name
      ? `${battery.module_count} × ${battery.module_name}`
      : `${num(battery.capacity_ah, 0)} А·ч при ${battery.system_voltage} В`;

  return [
    {
      key: 'load',
      label: 'Важные приборы',
      value: num(essentialW, 0),
      unit: 'Вт в среднем',
      note: 'то, что должно работать, пока нет света',
    },
    {
      key: 'hours',
      label: 'Время без сети',
      value: num(hours, 0),
      unit: 'ч',
      note: 'сколько аккумуляторы держат нагрузку',
    },
    {
      key: 'required',
      label: 'Энергия до нагрузки',
      value: num(required, 2),
      unit: 'кВт·ч',
      note: `${num(essentialW / 1000, 2)} кВт × ${num(hours, 0)} ч`,
    },
    {
      key: 'bank',
      label: 'Батарейный блок',
      value: num(battery.nominal_kwh, 1),
      unit: 'кВт·ч номинал',
      note: `${bank}; до нагрузки доходит ${num(battery.usable_kwh, 1)} кВт·ч`,
    },
    {
      key: 'power',
      label: 'Резерв',
      value: num(battery.backup_hours_actual ?? 0, 1),
      unit: 'ч',
      note: battery.capped
        ? `больше ${battery.max_modules ?? 4} АКБ не ставим — это меньше запрошенных ${num(hours, 0)} ч`
        : `не меньше запрошенных ${num(hours, 0)} ч`,
      accent: true,
    },
  ];
}

function daysIn(index: number): number {
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][index] ?? 30;
}
