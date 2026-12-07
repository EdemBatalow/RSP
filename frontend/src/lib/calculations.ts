/**
 * Клиентские формулы для мгновенных подсказок.
 *
 * Источник истины — бэкенд: он считает инсоляцию, перенос радиации на наклонную
 * плоскость, выработку по месяцам и подбор оборудования. Здесь только лёгкие
 * зеркала тех формул, которые нужны прямо во время ввода: сумма по приборам,
 * прикидка ёмкости АКБ и оценка потерь от ориентации ската. Эти значения
 * помечены в интерфейсе как предварительные и заменяются ответом сервера.
 */

import { DAYS_IN_MONTH, DAYS_IN_YEAR } from './consumption';
import type { Chemistry, DeviceInput, SystemType } from './types';

export const SYSTEM_PERFORMANCE_RATIO: Record<SystemType, number> = {
  off_grid: 0.62,
  hybrid: 0.72,
  on_grid: 0.78,
  backup: 0,
};

/** Есть ли в системе солнечные панели. Резервное питание — только инвертор и АКБ. */
export const SYSTEM_HAS_ARRAY: Record<SystemType, boolean> = {
  off_grid: true,
  hybrid: true,
  on_grid: true,
  backup: false,
};

/**
 * Как считается накопитель — зеркало `battery_sizing` на бэкенде.
 * Автономному дому нужны сутки расхода, гибридной системе и резервному питанию —
 * часы работы важных приборов при отключении сети.
 */
export const BATTERY_SIZING: Record<SystemType, 'days' | 'hours' | 'none'> = {
  off_grid: 'days',
  hybrid: 'hours',
  on_grid: 'none',
  backup: 'hours',
};

/** Больше четырёх аккумуляторов в блок резерва не ставят: 1 на 12 В, 2 на 24 В, 4 на 48 В. */
export const MAX_BACKUP_BATTERY_MODULES = 4;
export const DEFAULT_BACKUP_HOURS = 6;
export const DEFAULT_ESSENTIAL_LOAD_W = 500;

export const CHEMISTRY: Record<Chemistry, { label: string; dod: number; roundTrip: number }> = {
  AGM: { label: 'AGM', dod: 0.5, roundTrip: 0.85 },
  GEL: { label: 'GEL', dod: 0.55, roundTrip: 0.85 },
  LiFePO4: { label: 'LiFePO4', dod: 0.85, roundTrip: 0.95 },
};

export const INVERTER_EFFICIENCY = 0.93;

/** Суточное потребление по списку приборов, кВт·ч. */
export function dailyConsumption(devices: DeviceInput[]): number {
  const total = devices.reduce(
    (sum, device) => sum + (device.power_w * device.hours_per_day * device.quantity) / 1000,
    0,
  );
  return Math.round(total * 1000) / 1000;
}

/** Вклад одного прибора в суточное потребление, кВт·ч. */
export function deviceDaily(device: DeviceInput): number {
  return (device.power_w * device.hours_per_day * device.quantity) / 1000;
}

/** Присоединённая мощность всех приборов, Вт. */
export function connectedLoad(devices: DeviceInput[]): number {
  return devices.reduce((sum, device) => sum + device.power_w * device.quantity, 0);
}

function simultaneityFactor(count: number): number {
  if (count <= 2) return 1;
  if (count <= 5) return 0.8;
  if (count <= 10) return 0.7;
  return 0.6;
}

/** Длительная пиковая мощность с учётом коэффициента одновременности, Вт. */
export function peakLoad(devices: DeviceInput[]): number {
  if (devices.length === 0) return 0;
  const largest = Math.max(...devices.map((device) => device.power_w));
  return Math.max(largest, connectedLoad(devices) * simultaneityFactor(devices.length));
}

/**
 * Предварительная ёмкость батарейного блока, кВт·ч.
 * Номинальная ёмкость больше полезной на глубину разряда и КПД цепи.
 */
export function batteryPreview(
  dailyKwh: number,
  autonomyDays: number,
  chemistry: Chemistry,
): { usable: number; nominal: number } {
  const profile = CHEMISTRY[chemistry];
  const usable = dailyKwh * autonomyDays;
  const nominal = usable / Math.max(0.05, profile.dod * profile.roundTrip * INVERTER_EFFICIENCY);
  return { usable, nominal };
}

/**
 * Резерв на время отключения сети: важные приборы × часы.
 * Номинал больше полезной энергии на глубину разряда и КПД цепи.
 */
export function backupPreview(
  essentialLoadW: number,
  hours: number,
  chemistry: Chemistry,
): { usable: number; nominal: number } {
  const profile = CHEMISTRY[chemistry];
  const usable = (Math.max(0, essentialLoadW) / 1000) * Math.max(0, hours);
  const nominal = usable / Math.max(0.05, profile.dod * profile.roundTrip * INVERTER_EFFICIENCY);
  return { usable, nominal };
}

/**
 * Средняя мощность отмеченных приборов, Вт: суточная энергия, разложенная на 24 часа.
 * Холодильник на 150 Вт, работающий 8 ч в сутки, в среднем тянет 50 Вт.
 */
export function essentialLoad(devices: DeviceInput[]): number {
  const daily = devices
    .filter((device) => device.essential)
    .reduce((sum, device) => sum + device.power_w * device.hours_per_day * device.quantity, 0);
  return Math.round(daily / 24);
}

/**
 * Оптимальный угол наклона, аналитическая оценка в градусах.
 * Годовой режим — уточнённая зависимость 0.76·φ + 3.1, сезонные — φ ± 15°.
 * Точное значение приходит с сервера численным поиском по фактическому приходу.
 */
export function optimalTiltEstimate(latitude: number, season: 'year' | 'winter' | 'summer'): number {
  const phi = Math.abs(latitude);
  const raw = season === 'winter' ? phi + 15 : season === 'summer' ? phi - 15 : 0.76 * phi + 3.1;
  return Math.round(Math.max(0, Math.min(75, raw)) * 10) / 10;
}

/**
 * Быстрая оценка потерь от отклонения угла и азимута, доля 0…1.
 *
 * Зеркало `estimate_tilt_losses_analytic` на бэкенде: те же коэффициенты,
 * подобранные по модели переноса радиации. Нужна для мгновенной подсказки, пока
 * не ответил сервер; итоговое значение всегда приходит с сервера.
 * При изменении коэффициентов правьте обе реализации.
 */
const LOSS_TILT_COEFF = 9.01e-5;
const LOSS_AZIMUTH_COEFF = 0.33;
const LOSS_AZIMUTH_BASE = 0.1;

export function tiltLossEstimate(optimalTilt: number, actualTilt: number, azimuth: number): number {
  const tiltTerm = Math.min(LOSS_TILT_COEFF * (actualTilt - optimalTilt) ** 2, 0.9);

  const deviation = (Math.abs(azimuth) * Math.PI) / 180;
  const azimuthTerm = Math.min(
    LOSS_AZIMUTH_COEFF * (1 - Math.cos(deviation)) * (LOSS_AZIMUTH_BASE + actualTilt / 90),
    0.9,
  );

  const combined = 1 - (1 - tiltTerm) * (1 - azimuthTerm);
  return Math.max(0, Math.min(0.85, combined));
}

/** Уровень потерь для цветовой индикации и подписи. */
export function lossLevel(percent: number): {
  level: 'ok' | 'warn' | 'danger';
  text: string;
} {
  if (percent <= 5)
    return { level: 'ok', text: 'Отклонение некритично, корректировать скат не нужно.' };
  if (percent <= 15)
    return {
      level: 'warn',
      text: 'Заметные потери. Подставки под панели окупятся на дистанции.',
    };
  return {
    level: 'danger',
    text: 'Ориентация ската существенно снижает выработку. Рассмотрите другой скат или наземную установку.',
  };
}

/** Рекомендованное напряжение батарейной шины по мощности инвертора. */
export function systemVoltage(inverterPowerW: number): 12 | 24 | 48 {
  if (inverterPowerW <= 1200) return 12;
  if (inverterPowerW <= 3000) return 24;
  return 48;
}

/** Количество панелей под заданную мощность массива. */
export function panelCount(arrayPowerKw: number, panelPowerW: number): number {
  if (panelPowerW <= 0) return 0;
  return Math.max(1, Math.ceil((arrayPowerKw * 1000) / panelPowerW));
}

/* --------------------------------------------------------- размер массива */

export const SIZING_STRATEGY: Record<SystemType, 'worst_month' | 'annual_average'> = {
  off_grid: 'worst_month',
  hybrid: 'annual_average',
  on_grid: 'annual_average',
  backup: 'annual_average',
};

export interface DesignPoint {
  /** Приход на плоскость панелей в расчётный период, кВт·ч/м² в сутки. */
  poa: number;
  /** Суточное потребление того же периода, кВт·ч. */
  dailyKwh: number;
  /** Номер определяющего месяца (1–12) или null для среднегодового режима. */
  month: number | null;
}

/**
 * Расчётная точка: по какому месяцу считается массив.
 *
 * Зеркало `design_point` на бэкенде — нужно, чтобы на шагах «Солнце» и «Крыша»
 * показывать живую оценку до того, как сервер посчитает станцию целиком.
 * Итоговые числа всегда берутся из ответа сервера; при правке правьте обе
 * реализации.
 */
export function designPoint(
  monthlyPoa: number[],
  monthlyConsumptionKwh: number[],
  strategy: 'worst_month' | 'annual_average',
): DesignPoint {
  const daily = monthlyConsumptionKwh.map((value, index) => value / DAYS_IN_MONTH[index]);

  if (strategy === 'worst_month') {
    let worst = 0;
    for (let index = 1; index < 12; index += 1) {
      const current = daily[index] / Math.max(0.05, monthlyPoa[index]);
      const best = daily[worst] / Math.max(0.05, monthlyPoa[worst]);
      if (current > best) worst = index;
    }
    return { poa: monthlyPoa[worst], dailyKwh: daily[worst], month: worst + 1 };
  }

  const annualConsumption = monthlyConsumptionKwh.reduce((sum, value) => sum + value, 0);
  return { poa: annualPsh(monthlyPoa), dailyKwh: annualConsumption / DAYS_IN_YEAR, month: null };
}

/**
 * Среднегодовой приход на плоскость панелей, кВт·ч/м² в сутки.
 * Он же — «пиковые солнечные часы»: столько часов в сутки солнце светило бы с
 * эталонной мощностью 1 кВт/м², чтобы принести ту же энергию.
 */
export function annualPsh(monthlyPoa: number[]): number {
  const weighted = monthlyPoa.reduce((sum, value, index) => sum + value * DAYS_IN_MONTH[index], 0);
  return weighted / DAYS_IN_YEAR;
}

/** Требуемая пиковая мощность массива, кВт. */
export function requiredArrayKw(
  dailyKwh: number,
  poaKwhM2Day: number,
  performanceRatio: number,
): number {
  const effective = Math.max(0.1, poaKwhM2Day * performanceRatio);
  return dailyKwh / effective;
}
