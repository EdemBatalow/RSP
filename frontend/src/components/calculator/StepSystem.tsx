'use client';

import { Ask, Live, Row, ToolHead } from '@/components/calculator/parts';
import { NumberInput } from '@/components/ui/Field';
import { Note, OptionRows } from '@/components/ui/Primitives';
import { CHEMISTRY, batteryPreview, systemVoltage } from '@/lib/calculations';
import { MONTHS_FULL, daysWord, num, panelsWord } from '@/lib/format';
import type { Chemistry, SystemType } from '@/lib/types';
import { useCalculator } from '@/store/calculator';

/**
 * Шаг 05 — система.
 *
 * Последний вопрос перед расчётом и единственный, где выбор меняет не цифры
 * дома, а инженерное решение: есть ли сеть, сколько держать без солнца и на
 * чём. От него зависят и потери, и тип инвертора, и стоимость всего проекта —
 * поэтому рядом с выбором сразу стоит его цена в киловатт-часах.
 */

const SYSTEM_OPTIONS: Array<{ value: SystemType; label: string; hint: string }> = [
  {
    value: 'hybrid',
    label: 'Гибридная — сеть есть, но ненадёжна',
    hint: 'Днём работает от солнца, при нехватке берёт из сети или аккумуляторов. Массив считается по среднему за год.',
  },
  {
    value: 'off_grid',
    label: 'Автономная — сети нет совсем',
    hint: 'Вся энергия проходит через аккумуляторы, массив считается по худшему месяцу. Самая дорогая конфигурация.',
  },
  {
    value: 'on_grid',
    label: 'Сетевая — сеть стабильна',
    hint: 'Накопитель не нужен, задача — снизить счёт. Дешевле остальных вдвое-втрое.',
  },
];

const AUTONOMY_OPTIONS = [
  { value: 1, label: 'Сутки', hint: 'Минимальный резерв, самый дешёвый блок' },
  { value: 2, label: 'Двое суток', hint: 'Разумный баланс для юга России' },
  { value: 3, label: 'Трое суток', hint: 'Для объектов без сети и затяжной облачности' },
];

const CHEMISTRY_OPTIONS: Array<{ value: Chemistry; label: string; hint: string }> = [
  { value: 'AGM', label: 'AGM', hint: 'Глубина разряда 50 % — номинал вдвое больше полезной ёмкости' },
  { value: 'GEL', label: 'GEL', hint: 'Глубина разряда 55 %, дольше служит' },
  { value: 'LiFePO4', label: 'LiFePO4', hint: 'Глубина разряда 85 %, вдвое компактнее и легче' },
];

export function StepSystem() {
  const state = useCalculator();
  const profile = state.profile();
  const preview = state.preview();

  const needsBattery = state.systemType !== 'on_grid';
  const battery = batteryPreview(profile.peakDailyKwh, state.autonomyDays, state.chemistry);
  const chemistry = CHEMISTRY[state.chemistry];
  const voltage = systemVoltage(Math.max(2000, (preview.requiredKw ?? 1) * 1000 * 0.9));

  return (
    <div className="grid-12 gap-y-10">
      <div className="col-span-12 lg:col-span-5 xl:col-span-4">
        <Ask index="05 · Система" question="Как станция должна работать?">
          Один и тот же дом с одной и той же крышей даёт три очень разных проекта. Разница не в
          панелях — в том, что делать, когда солнца нет.
        </Ask>

        <div className="mt-9 border-t border-[var(--rule)] pt-6">
          <div className="type-index text-graphite-500">Предварительно</div>
          <dl className="mt-3">
            <Row
              term="Мощность массива"
              value={
                preview.requiredKw !== null ? (
                  <>
                    <Live value={preview.requiredKw} digits={2} /> кВт
                  </>
                ) : (
                  '—'
                )
              }
              note={
                preview.panelCount !== null
                  ? `${preview.panelCount} ${panelsWord(preview.panelCount)} по ${preview.panelPowerW} Вт`
                  : undefined
              }
              accent
            />
            <Row
              term="Потери системы"
              value={`${num((1 - preview.performanceRatio) * 100, 0)} %`}
              note={`PR ${num(preview.performanceRatio, 2)}`}
            />
            {preview.designMonth !== null && (
              <Row
                term="Расчётный месяц"
                value={MONTHS_FULL[preview.designMonth - 1]}
                note={`${num(preview.designDailyKwh, 1)} кВт·ч в сутки`}
              />
            )}
            {needsBattery && (
              <>
                <Row
                  term="Полезная ёмкость"
                  value={
                    <>
                      <Live value={battery.usable} digits={1} /> кВт·ч
                    </>
                  }
                  note={`${num(profile.peakDailyKwh, 1)} кВт·ч × ${state.autonomyDays} ${daysWord(state.autonomyDays)}`}
                />
                <Row
                  term="Номинальная ёмкость"
                  value={
                    <>
                      <Live value={battery.nominal} digits={1} /> кВт·ч
                    </>
                  }
                  note={`глубина разряда ${num(chemistry.dod * 100, 0)} %, КПД цепи`}
                />
                <Row term="Напряжение шины" value={`${voltage} В`} />
              </>
            )}
          </dl>
          <p className="type-small mt-4 text-graphite-500">
            Оценка по тем же формулам, но без переноса радиации по часам — точные значения
            вернёт расчёт.
          </p>
        </div>
      </div>

      <div className="col-span-12 lg:col-span-7 lg:col-start-6 xl:col-span-8 xl:col-start-5">
        <div className="flex flex-col gap-9">
          <section>
            <h3 className="type-subtitle">Отношения с сетью</h3>
            <OptionRows
              ariaLabel="Тип системы"
              className="mt-4"
              options={SYSTEM_OPTIONS}
              value={state.systemType}
              onChange={state.setSystemType}
            />
          </section>

          {needsBattery ? (
            <>
              <section>
                <h3 className="type-subtitle">Сколько держать без солнца</h3>
                <p className="type-small mt-2 text-graphite-600">
                  Резерв считается по самому тяжёлому месяцу — {MONTHS_FULL[profile.peakMonth]}ю с
                  расходом {num(profile.peakDailyKwh, 1)} кВт·ч в сутки. Блок, рассчитанный на
                  средний день года, зимой не вытянет заявленных суток.
                </p>
                <OptionRows
                  ariaLabel="Запас автономности"
                  className="mt-4"
                  options={AUTONOMY_OPTIONS}
                  value={state.autonomyDays}
                  onChange={state.setAutonomyDays}
                />
              </section>

              <section>
                <h3 className="type-subtitle">Тип аккумуляторов</h3>
                <p className="type-small mt-2 text-graphite-600">
                  Глубина разряда определяет, во сколько раз номинальная ёмкость больше полезной,
                  и вместе с ней — цену блока.
                </p>
                <OptionRows
                  ariaLabel="Тип аккумуляторов"
                  className="mt-4"
                  options={CHEMISTRY_OPTIONS}
                  value={state.chemistry}
                  onChange={state.setChemistry}
                />
              </section>
            </>
          ) : (
            <Note level="info">
              Сетевая станция работает без накопителя: излишки уходят в сеть, нехватку она же и
              покрывает. Запас автономности и тип аккумуляторов на расчёт не влияют.
            </Note>
          )}

          <section className="border-t border-[var(--rule)] pt-7">
            <div className="border border-[var(--rule)] bg-paper-0">
              <ToolHead label="Экономика" />
              <div className="grid gap-6 px-5 py-5 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-start">
                <NumberInput
                  label="Тариф на электроэнергию"
                  suffix="₽/кВт·ч"
                  min={0.5}
                  max={100}
                  step={0.1}
                  value={state.tariff}
                  onChange={(event) => state.setTariff(Number(event.target.value) || 0)}
                />
                <p className="type-small text-graphite-600">
                  По нему считается экономия и срок окупаемости. Учитывается только та выработка,
                  которая замещает покупку из сети: излишки у частного лица сетевая компания, как
                  правило, не выкупает, поэтому оценка заведомо осторожная.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
