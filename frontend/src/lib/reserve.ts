/**
 * Подпись резерва накопителя.
 *
 * У гибридной системы и резервного питания аккумуляторы держат важные приборы
 * на время отключения сети — резерв меряется часами. Автономному дому без сети
 * нужен запас на сутки расхода — там резерв меряется сутками.
 */

import { num } from './format';
import type { BatterySizing } from './types';

interface ReserveSource {
  battery_sizing?: BatterySizing;
  backup_hours?: number | null;
  autonomy_days: number;
}

/** «7,6 ч резерва» или «2 сут автономии». */
export function reserveLabel(source: ReserveSource): string {
  if (source.battery_sizing === 'hours' && source.backup_hours != null) {
    return `${num(source.backup_hours, 1)} ч резерва`;
  }
  return `${num(source.autonomy_days, 0)} сут автономии`;
}

/** Окончание фразы «… кВт·ч доходит до нагрузки — …». */
export function reserveReason(source: ReserveSource): string {
  if (source.battery_sizing === 'hours' && source.backup_hours != null) {
    return `${num(source.backup_hours, 1)} ч для важных приборов при отключении сети`;
  }
  return `${num(source.autonomy_days, 0)} сут без солнца`;
}
