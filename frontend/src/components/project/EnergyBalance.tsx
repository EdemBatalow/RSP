'use client';

import { motion, useReducedMotion } from 'framer-motion';

import { Live } from '@/components/calculator/parts';
import { energyBalance, shortfallSource, surplusFate } from '@/lib/balance';
import { cn } from '@/lib/cn';
import { MONTHS_FULL, num, percent } from '@/lib/format';
import type { Configuration } from '@/lib/types';

/**
 * Куда девается энергия за год.
 *
 * Две полосы одной длины — расход и выработка, — разложенные на общие части.
 * Совпадающий кусок это то, что станция реально закрывает; хвосты по краям —
 * нехватка зимой и излишек летом. Такую картинку читают без легенды: видно, что
 * дело не в сумме за год, а в том, что она приходит не тогда, когда нужна.
 *
 * Считается по месяцам, а не делением годовых сумм: 105 % за год не означают,
 * что из сети не возьмут ни киловатта.
 */

export function EnergyBalance({ configuration }: { configuration: Configuration }) {
  const reduced = useReducedMotion();
  const { metrics, selection } = configuration;

  const balance = energyBalance(
    metrics.monthly_generation_kwh,
    metrics.monthly_consumption_kwh,
  );

  // Обе полосы меряются одной шкалой, иначе их нельзя сравнивать глазами.
  const scale = Math.max(balance.consumption, balance.generation, 1);
  const width = (value: number) => `${(value / scale) * 100}%`;

  /*
   * Рост от монтажа, а не от попадания в кадр. Полоса, начинающаяся с нулевой
   * ширины, ничего не сообщает, пока не сработает наблюдатель, — а он на этом
   * экране ненадёжен: блок часто оказывается видимым сразу, ещё до прокрутки.
   * Числа рядом досчитываются тем же способом, и полосы должны идти с ними.
   *
   * Ширина сегмента задаётся стилем, поэтому здесь `style` не возвращается:
   * при расширении объекта он затирал бы ширину, и полоса оставалась пустой.
   */
  const grow = (delay: number) => ({
    initial: { scaleX: 0 },
    animate: { scaleX: 1 },
    transition: reduced ? { duration: 0 } : { duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] },
  });

  const deficitLabel =
    balance.deficitMonths.length === 0
      ? 'ни одного месяца с нехваткой'
      : balance.deficitMonths.length === 12
        ? 'нехватка во все месяцы'
        : `нехватка в ${balance.deficitMonths.length} ${
            balance.deficitMonths.length === 1 ? 'месяце' : 'месяцах'
          }: ${balance.deficitMonths
            .slice(0, 4)
            .map((month) => MONTHS_FULL[month - 1])
            .join(', ')}${balance.deficitMonths.length > 4 ? ' и других' : ''}`;

  return (
    <section className="grid-12 gap-y-10">
      <div className="col-span-12 lg:col-span-4">
        <h3 className="type-index text-graphite-500">Энергетический баланс</h3>

        <div className="mt-5 flex items-baseline gap-3">
          <Live
            value={balance.coveredPercent}
            duration={1100}
            className="type-figure text-green-700"
          />
          <span className="type-lede text-graphite-600">%</span>
        </div>
        <p className="type-body mt-4 max-w-[40ch] text-graphite-700">
          годового расхода закрывает собственная выработка. Остальное —{' '}
          {shortfallSource(metrics.system_type, Boolean(selection.batteries))}.
        </p>
        <p className="type-small mt-4 max-w-[44ch] text-graphite-500">
          Баланс сведён по месяцам: {deficitLabel}. Внутри суток солнце и нагрузка тоже не
          совпадают, поэтому без накопителя доля собственной энергии на практике ниже.
        </p>
      </div>

      <div className="col-span-12 lg:col-span-7 lg:col-start-6">
        <Bar
          label="Потребление"
          total={balance.consumption}
          segments={[
            {
              key: 'covered',
              value: balance.covered,
              tone: 'bg-green-600',
              title: 'закрыто солнцем',
            },
            {
              key: 'shortfall',
              value: balance.shortfall,
              tone: 'bg-graphite-300',
              title: selection.batteries ? 'из накопителя и сети' : 'из сети',
            },
          ]}
          width={width}
          grow={grow}
          delay={0}
        />

        <Bar
          label="Выработка"
          total={balance.generation}
          className="mt-8"
          segments={[
            {
              key: 'used',
              value: balance.covered,
              tone: 'bg-green-600',
              title: 'пошло в дом',
            },
            {
              key: 'surplus',
              value: balance.surplus,
              tone: 'bg-cyan-400',
              title: 'излишек',
            },
          ]}
          width={width}
          grow={grow}
          delay={0.14}
        />

        <p className="type-small mt-7 max-w-[64ch] border-t border-[var(--rule)] pt-4 text-graphite-500">
          Излишек {num(balance.surplus)} кВт·ч {surplusFate(metrics.system_type)}. Его имеет смысл
          направить на бойлер, кондиционер или зарядку автомобиля — тогда он тоже станет
          экономией.
        </p>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------- полоса */

interface Segment {
  key: string;
  value: number;
  tone: string;
  title: string;
}

function Bar({
  label,
  total,
  segments,
  width,
  grow,
  delay,
  className,
}: {
  label: string;
  total: number;
  segments: Segment[];
  width: (value: number) => string;
  grow: (delay: number) => Record<string, unknown>;
  delay: number;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-4">
        <span className="type-index text-graphite-500">{label}</span>
        <span className="numeric text-[0.9375rem] text-graphite-900">
          {num(total)} <span className="type-small text-graphite-500">кВт·ч в год</span>
        </span>
      </div>

      <div className="mt-2.5 flex h-9 w-full overflow-hidden rounded-[2px] bg-paper-200">
        {segments.map((segment, index) => (
          <motion.div
            key={segment.key}
            className={cn('h-full', segment.tone)}
            style={{ width: width(segment.value), originX: 0 }}
            {...grow(delay + index * 0.08)}
          />
        ))}
      </div>

      <dl className="mt-2.5 flex flex-wrap gap-x-7 gap-y-1">
        {segments.map((segment) => (
          <div key={segment.key} className="flex items-baseline gap-2">
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-[1px]', segment.tone)} aria-hidden />
            <dt className="type-small text-graphite-600">{segment.title}</dt>
            <dd className="numeric type-small text-graphite-900">
              {num(segment.value)} кВт·ч
              <span className="text-graphite-500">
                {' '}
                · {percent(total > 0 ? (segment.value / total) * 100 : 0)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
