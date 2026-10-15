/**
 * Энергетический баланс года.
 *
 * Годовое «выработка ÷ потребление» отвечает не на тот вопрос, который задаёт
 * владелец дома. Станция на 105 % годового расхода не означает, что из сети не
 * возьмут ни киловатта: летом она отдаёт лишнее, зимой не добирает. Поэтому
 * баланс считается по месяцам и складывается — это самое честное, что можно
 * сказать, не имея почасового профиля.
 *
 *     покрыто        Σ min(выработка, расход)
 *     нехватка       Σ max(0, расход − выработка)
 *     излишек        Σ max(0, выработка − расход)
 *
 * Помесячное сложение всё ещё оптимистично: внутри месяца солнце светит днём, а
 * чайник включают вечером. Поэтому величина названа «покрыто по месяцам», а не
 * «использовано из своей выработки», и рядом с ней всегда стоит оговорка.
 */

export interface EnergyBalance {
  /** Годовой расход, кВт·ч. */
  consumption: number;
  /** Годовая выработка, кВт·ч. */
  generation: number;
  /** Выработка, попавшая в месяцы, где она востребована. */
  covered: number;
  /** Сколько придётся взять из сети или накопителя. */
  shortfall: number;
  /** Сколько уйдёт мимо потребления. */
  surplus: number;
  /** Доля расхода, закрытая собственной выработкой, 0…100. */
  coveredPercent: number;
  /** Месяцы, где выработка не закрывает расход, номерами 1…12. */
  deficitMonths: number[];
}

export function energyBalance(
  monthlyGeneration: readonly number[],
  monthlyConsumption: readonly number[],
): EnergyBalance {
  let consumption = 0;
  let generation = 0;
  let covered = 0;
  let shortfall = 0;
  let surplus = 0;
  const deficitMonths: number[] = [];

  for (let index = 0; index < 12; index += 1) {
    const gen = Math.max(0, monthlyGeneration[index] ?? 0);
    const cons = Math.max(0, monthlyConsumption[index] ?? 0);

    consumption += cons;
    generation += gen;
    covered += Math.min(gen, cons);

    if (gen < cons) {
      shortfall += cons - gen;
      deficitMonths.push(index + 1);
    } else {
      surplus += gen - cons;
    }
  }

  return {
    consumption,
    generation,
    covered,
    shortfall,
    surplus,
    coveredPercent: consumption > 0 ? (covered / consumption) * 100 : 0,
    deficitMonths,
  };
}

/** Куда уходит нехватка: у каждой схемы работы свой ответ. */
export function shortfallSource(systemType: string, hasBattery: boolean): string {
  if (systemType === 'off_grid') return 'из накопителя и резервного генератора';
  if (hasBattery) return 'из накопителя, а при его разряде — из сети';
  return 'из сети';
}

/** Куда девается излишек. */
export function surplusFate(systemType: string): string {
  if (systemType === 'off_grid') {
    return 'останется невыработанным: контроллер ограничит массив, когда блок заряжен';
  }
  return 'уйдёт в сеть; у частного лица её, как правило, не выкупают';
}
