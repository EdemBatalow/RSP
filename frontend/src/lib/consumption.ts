/**
 * Профиль потребления объекта.
 *
 * Расчётный слой первого шага: любые способы ввода — типовой дом, среднее за
 * месяц, двенадцать цифр из квитанций, список приборов — приводятся здесь к
 * одному виду: расход по месяцам в кВт·ч. Дальше с ним работает и интерфейс,
 * и запрос к серверу, который считает станцию именно по этому профилю.
 *
 * Логика намеренно живёт вне компонентов: способ ввода — это про интерфейс,
 * а профиль — про расчёт, и заменить один из них должно быть можно, не трогая
 * другой.
 */

import type { DeviceInput } from './types';

export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
export const DAYS_IN_YEAR = 365;

export type LoadMode = 'typical' | 'average' | 'monthly' | 'devices';

export interface Profile {
  /** Расход по месяцам, кВт·ч, январь → декабрь. */
  monthly: number[];
  annualKwh: number;
  /** Средний месяц — то, что человек видит в квитанции. */
  averageMonthlyKwh: number;
  /** Среднесуточный расход за год. */
  dailyKwh: number;
  /** Суточный расход самого тяжёлого месяца: по нему считается резерв АКБ. */
  peakDailyKwh: number;
  peakMonth: number;
  /** Отношение тяжёлого месяца к лёгкому: 1 — расход ровный весь год. */
  seasonality: number;
}

/* --------------------------------------------------------------- построение */

/**
 * Профиль из формы годового графика.
 *
 * `shape` — относительная суточная мощность по месяцам; масштаб подбирается так,
 * чтобы годовая сумма совпала с заданной. Через суточный расход, а не через
 * долю месяца: февраль короче января на три дня, и делить год на двенадцать
 * равных частей значит завышать февраль.
 */
export function profileFromShape(annualKwh: number, shape: readonly number[]): number[] {
  const weighted = shape.reduce((sum, value, index) => sum + value * DAYS_IN_MONTH[index], 0);
  if (weighted <= 0) return DAYS_IN_MONTH.map((days) => (annualKwh * days) / DAYS_IN_YEAR);
  const scale = annualKwh / weighted;
  return shape.map((value, index) => round1(value * scale * DAYS_IN_MONTH[index]));
}

/** Ровный расход: столько-то в среднем за месяц, без сезонности. */
export function flatProfile(averageMonthlyKwh: number): number[] {
  const annual = Math.max(0, averageMonthlyKwh) * 12;
  return DAYS_IN_MONTH.map((days) => round1((annual * days) / DAYS_IN_YEAR));
}

/** Список приборов не несёт сезонности — считаем нагрузку одинаковой весь год. */
export function profileFromDevices(devices: DeviceInput[]): number[] {
  const daily = devices.reduce(
    (sum, device) => sum + (device.power_w * device.hours_per_day * device.quantity) / 1000,
    0,
  );
  return DAYS_IN_MONTH.map((days) => round1(daily * days));
}

/* ----------------------------------------------------------------- сводка */

export function summarize(monthly: number[]): Profile {
  const safe = normalize(monthly);
  const annual = safe.reduce((sum, value) => sum + value, 0);

  let peakMonth = 0;
  let peakDaily = 0;
  let minDaily = Number.POSITIVE_INFINITY;
  safe.forEach((value, index) => {
    const daily = value / DAYS_IN_MONTH[index];
    if (daily > peakDaily) {
      peakDaily = daily;
      peakMonth = index;
    }
    if (daily < minDaily) minDaily = daily;
  });

  return {
    monthly: safe,
    annualKwh: annual,
    averageMonthlyKwh: annual / 12,
    dailyKwh: annual / DAYS_IN_YEAR,
    peakDailyKwh: peakDaily,
    peakMonth,
    seasonality: minDaily > 0 ? peakDaily / minDaily : 1,
  };
}

/** Двенадцать конечных неотрицательных чисел — что бы ни пришло из хранилища. */
export function normalize(monthly: readonly number[] | null | undefined): number[] {
  const source = monthly ?? [];
  return DAYS_IN_MONTH.map((_, index) => {
    const value = Number(source[index]);
    return Number.isFinite(value) && value > 0 ? round1(value) : 0;
  });
}

/** Пропорционально пересобрать профиль под новый средний месяц. */
export function rescale(monthly: number[], averageMonthlyKwh: number): number[] {
  const current = monthly.reduce((sum, value) => sum + value, 0);
  const target = Math.max(0, averageMonthlyKwh) * 12;
  if (current <= 0) return flatProfile(averageMonthlyKwh);
  const factor = target / current;
  return monthly.map((value) => round1(value * factor));
}

/* ------------------------------------------------------------- типовые дома */

export interface HousePreset {
  slug: string;
  title: string;
  hint: string;
  averageMonthlyKwh: number;
  shape: readonly number[];
}

/**
 * Типовые дома юга России — точка старта для того, кто не помнит своих цифр.
 *
 * Формы графиков разные и по существу: дача живёт летом, газифицированный дом
 * даёт зимний максимум за счёт освещения и насосов, а дом с кондиционерами —
 * летний. Средние значения соответствуют счетам за электроэнергию, отопление
 * электричеством сюда не входит: оно удваивает расход и требует своих цифр.
 */
export const HOUSE_PRESETS: readonly HousePreset[] = [
  {
    slug: 'dacha',
    title: 'Дача, сезонное проживание',
    hint: 'Приезжают с мая по сентябрь, зимой дом законсервирован',
    averageMonthlyKwh: 120,
    shape: [0.25, 0.25, 0.4, 0.9, 1.6, 2.1, 2.3, 2.2, 1.5, 0.6, 0.3, 0.25],
  },
  {
    slug: 'house-gas',
    title: 'Дом 80–120 м², отопление газом',
    hint: 'Семья из трёх человек, электричество — быт и освещение',
    averageMonthlyKwh: 280,
    shape: [1.25, 1.2, 1.1, 0.95, 0.85, 0.85, 0.9, 0.9, 0.9, 1.0, 1.15, 1.25],
  },
  {
    slug: 'house-pump',
    title: 'Дом 150 м², скважина и бойлер',
    hint: 'Постоянное проживание, электрический водонагреватель',
    averageMonthlyKwh: 450,
    shape: [1.2, 1.15, 1.05, 0.95, 0.9, 0.95, 1.0, 1.0, 0.9, 0.95, 1.1, 1.2],
  },
  {
    slug: 'house-ac',
    title: 'Дом 200 м² с кондиционерами',
    hint: 'Летний пик: сплит-системы работают с июня по сентябрь',
    averageMonthlyKwh: 620,
    shape: [0.85, 0.8, 0.8, 0.85, 1.05, 1.35, 1.5, 1.45, 1.1, 0.85, 0.8, 0.85],
  },
] as const;

export function presetProfile(preset: HousePreset): number[] {
  return profileFromShape(preset.averageMonthlyKwh * 12, preset.shape);
}

/* --------------------------------------------------------------- служебное */

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
