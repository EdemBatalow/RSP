'use client';

import { useEffect, useMemo } from 'react';

import { Ask, Live, Row, ToolHead } from '@/components/calculator/parts';
import { NumberInput, SelectInput } from '@/components/ui/Field';
import { Note, OptionRows, Segmented } from '@/components/ui/Primitives';
import {
  BATTERY_SIZING,
  CHEMISTRY,
  MAX_BACKUP_BATTERY_MODULES,
  INVERTER_EFFICIENCY,
  backupPreview,
  batteryPreview,
  systemVoltage,
} from '@/lib/calculations';
import { cn } from '@/lib/cn';
import { MONTHS_FULL, daysWord, money, num, panelsWord } from '@/lib/format';
import type { Battery, Chemistry, Inverter, SystemType } from '@/lib/types';
import { useCatalog } from '@/lib/useCatalog';
import { useCalculator } from '@/store/calculator';

/**
 * Шаг 05 — система.
 *
 * Последний вопрос перед расчётом и единственный, где выбор меняет не цифры
 * дома, а инженерное решение: есть ли сеть, сколько держаться без неё и на
 * чём. От него зависят и потери, и тип инвертора, и стоимость всего проекта —
 * поэтому рядом с выбором сразу стоит его цена в киловатт-часах.
 *
 * Накопитель считается двумя способами. Дому без сети нужны сутки расхода:
 * ночью и в пасмурные дни других источников нет. Если сеть есть, аккумуляторы
 * нужны только на время отключений — на часы работы важных приборов, и блок
 * собирается, как его покупают: 1–4 аккумулятора.
 */

const SYSTEM_OPTIONS: Array<{ value: SystemType; label: string; hint: string }> = [
  {
    value: 'hybrid',
    label: 'Гибридная — сеть есть, но отключают',
    hint: 'Днём работает от солнца, при нехватке берёт из сети. Аккумуляторы держат важные приборы, пока света нет.',
  },
  {
    value: 'off_grid',
    label: 'Автономная — сети нет совсем',
    hint: 'Вся энергия проходит через аккумуляторы: им нужен запас на сутки и больше. Самая дорогая конфигурация.',
  },
  {
    value: 'on_grid',
    label: 'Сетевая — сеть стабильна',
    hint: 'Накопитель не нужен, задача — снизить счёт. Дешевле остальных вдвое-втрое.',
  },
];

const AUTONOMY_OPTIONS = [
  { value: 1, label: 'Сутки', hint: 'Минимум для дома без сети' },
  { value: 2, label: 'Двое суток', hint: 'Разумный запас на пасмурные дни' },
  { value: 3, label: 'Трое суток', hint: 'Для затяжной облачности' },
];

const BACKUP_HOUR_OPTIONS = [
  { value: 3, label: '3 часа', hint: 'Короткие плановые отключения' },
  { value: 6, label: '6 часов', hint: 'Вечер или ночь без света — обычно этого хватает' },
  { value: 12, label: '12 часов', hint: 'Долгие аварийные отключения' },
  { value: 24, label: 'Сутки', hint: 'Свет отключают на целый день' },
];

const ESSENTIAL_OPTIONS = [
  { value: 300, label: '300 Вт', hint: 'Холодильник, свет и роутер' },
  { value: 500, label: '500 Вт', hint: 'Плюс насос отопления или скважины' },
  { value: 800, label: '800 Вт', hint: 'Плюс телевизор, компьютер и зарядка гаджетов' },
  { value: 1500, label: '1,5 кВт', hint: 'Почти весь дом, кроме нагрева и кондиционеров' },
];

/** Какие инверторы подходят к схеме — зеркало подбора на бэкенде. */
const ACCEPTED_INVERTERS: Record<SystemType, string[]> = {
  hybrid: ['hybrid'],
  off_grid: ['off_grid', 'hybrid'],
  on_grid: ['on_grid', 'hybrid'],
  backup: ['off_grid', 'hybrid'],
};

function inverterLabel(item: Inverter): string {
  const bus = item.battery_voltage ? `${item.battery_voltage} В` : 'без АКБ';
  return `${item.name} · ${num(item.power_w / 1000, 1)} кВт · ${bus} · ${money(item.price)}`;
}

function batteryLabel(item: Battery): string {
  return `${item.name} · ${item.capacity_ah} А·ч ${item.voltage} В · ${money(item.price)}`;
}

const CHEMISTRY_OPTIONS: Array<{ value: Chemistry; label: string; hint: string }> = [
  { value: 'AGM', label: 'AGM', hint: 'Глубина разряда 50 % — номинал вдвое больше полезной ёмкости' },
  { value: 'GEL', label: 'GEL', hint: 'Глубина разряда 55 %, дольше служит' },
  { value: 'LiFePO4', label: 'LiFePO4', hint: 'Глубина разряда 85 %, вдвое компактнее и легче' },
];

export function StepSystem() {
  const state = useCalculator();
  const profile = state.profile();
  const preview = state.preview();

  const hasArray = state.hasArray();
  const sizing = BATTERY_SIZING[state.systemType];
  const essentialW = state.effectiveEssentialLoad();
  const fromDevices = state.essentialFromDevices();

  const battery =
    sizing === 'hours'
      ? backupPreview(essentialW, state.backupHours, state.chemistry)
      : batteryPreview(profile.peakDailyKwh, state.autonomyDays, state.chemistry);
  const chemistry = CHEMISTRY[state.chemistry];
  const estimatedVoltage = hasArray
    ? systemVoltage(Math.max(2000, (preview.requiredKw ?? 1) * 1000 * 0.9))
    : systemVoltage(Math.max(1000, essentialW * 1.25));

  /* ---------------------------------------------- оборудование из каталога */
  const catalog = useCatalog();
  const {
    batteryId, inverterId, batteryCount, setBatteryId, setInverterId, setBatteryCount, setChemistry,
  } = state;

  // Только те типы аккумуляторов, которые реально есть в каталоге магазина.
  const chemistryOptions = useMemo(
    () =>
      catalog
        ? CHEMISTRY_OPTIONS.filter((option) =>
            catalog.batteries.some((item) => item.type === option.value),
          )
        : CHEMISTRY_OPTIONS,
    [catalog],
  );
  const inverterOptions = useMemo(
    () =>
      (catalog?.inverters ?? [])
        .filter((item) => ACCEPTED_INVERTERS[state.systemType].includes(item.type))
        .sort((a, b) => a.power_w - b.power_w || a.price - b.price),
    [catalog, state.systemType],
  );
  const batteryOptions = useMemo(
    () =>
      (catalog?.batteries ?? [])
        .filter((item) => item.type === state.chemistry)
        .sort((a, b) => a.capacity_ah - b.capacity_ah || a.price - b.price),
    [catalog, state.chemistry],
  );
  const chosenInverter = inverterOptions.find((item) => item.id === inverterId) ?? null;
  const chosenBattery = batteryOptions.find((item) => item.id === batteryId) ?? null;

  // Напряжение шины задаёт инвертор; аккумуляторы по 12 В соединяются в цепочки
  // до этого напряжения, поэтому допустимое количество кратно длине цепочки.
  const voltage = chosenInverter?.battery_voltage ?? estimatedVoltage;
  const moduleVoltage = chosenBattery?.voltage ?? 12;
  const series = Math.max(1, Math.round(voltage / moduleVoltage));
  const countOptions = useMemo(() => {
    const counts: number[] = [];
    for (let count = series; count <= MAX_BACKUP_BATTERY_MODULES; count += series) counts.push(count);
    return counts.length ? counts : [series];
  }, [series]);

  // Выбор, который больше не подходит к схеме, сбрасывается на автоматический.
  useEffect(() => {
    if (!catalog) return;
    if (chemistryOptions.length && !chemistryOptions.some((option) => option.value === state.chemistry)) {
      setChemistry(chemistryOptions[0].value);
    }
    if (inverterId !== null && !chosenInverter) setInverterId(null);
    if (batteryId !== null && !chosenBattery) setBatteryId(null);
  }, [
    catalog, chemistryOptions, state.chemistry, inverterId, chosenInverter, batteryId, chosenBattery,
    setChemistry, setInverterId, setBatteryId,
  ]);
  useEffect(() => {
    if (batteryCount !== null && !countOptions.includes(batteryCount)) setBatteryCount(null);
  }, [batteryCount, countOptions, setBatteryCount]);

  // Сколько продержится выбранный блок — оценка до расчёта.
  const chosenBankHours =
    chosenBattery && batteryCount && essentialW > 0
      ? (batteryCount *
          chosenBattery.nominal_kwh *
          chosenBattery.dod *
          (CHEMISTRY[chosenBattery.type as Chemistry]?.roundTrip ?? 0.85) *
          INVERTER_EFFICIENCY) /
        (essentialW / 1000)
      : null;

  return (
    <div className="grid-12 gap-y-10">
      <div className="col-span-12 lg:col-span-5 xl:col-span-4">
        {hasArray ? (
          <Ask index="05 · Система" question="Как станция должна работать?">
            Один и тот же дом с одной и той же крышей даёт три очень разных проекта. Разница не в
            панелях — в том, что делать, когда солнца или сети нет.
          </Ask>
        ) : (
          <Ask index="05 · Система" question="Что держать, пока нет света?">
            Резервное питание без панелей: инвертор заряжает аккумуляторы от сети, а при
            отключении за доли секунды переводит на них важные приборы.
          </Ask>
        )}

        <div className="mt-9 border-t border-[var(--rule)] pt-6">
          <div className="type-index text-graphite-500">Предварительно</div>
          <dl className="mt-3">
            {hasArray && (
              <>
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
              </>
            )}
            {sizing === 'hours' && (
              <>
                <Row
                  term="Резерв"
                  value={`${num(state.backupHours, 0)} ч`}
                  note={`приборы на ${num(essentialW, 0)} Вт в среднем`}
                  accent={!hasArray}
                />
                <Row
                  term="Энергия до нагрузки"
                  value={
                    <>
                      <Live value={battery.usable} digits={1} /> кВт·ч
                    </>
                  }
                  note={`${num(essentialW / 1000, 2)} кВт × ${num(state.backupHours, 0)} ч`}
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
                <Row
                  term="Батарейный блок"
                  value={
                    batteryCount
                      ? `${batteryCount} АКБ`
                      : `до ${MAX_BACKUP_BATTERY_MODULES} АКБ`
                  }
                  note={`шина ${voltage} В; ${chosenBattery ? chosenBattery.name : 'модель подберётся из каталога'}`}
                />
                {chosenBankHours !== null && (
                  <Row
                    term="Хватит примерно на"
                    value={`${num(chosenBankHours, 1)} ч`}
                    note={`${batteryCount} × ${chosenBattery?.capacity_ah} А·ч при ${num(essentialW, 0)} Вт`}
                    accent
                  />
                )}
              </>
            )}
            {sizing === 'days' && (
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
            <Row
              term="Инвертор"
              value={chosenInverter ? `${num(chosenInverter.power_w / 1000, 1)} кВт` : 'авто'}
              note={chosenInverter ? chosenInverter.name : 'подберётся из каталога по нагрузке'}
            />
          </dl>
          <p className="type-small mt-4 text-graphite-500">
            Оценка по тем же формулам, что на сервере, — точные значения и состав блока вернёт
            расчёт.
          </p>
        </div>
      </div>

      <div className="col-span-12 lg:col-span-7 lg:col-start-6 xl:col-span-8 xl:col-start-5">
        <div className="flex flex-col gap-9">
          {hasArray ? (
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
          ) : (
            <Note level="info">
              Резервное питание не снижает счёт за электричество — оно нужно, чтобы дом или
              квартира не оставались без света. Солнечные панели можно добавить позже: на шаге
              «Дом» выберите вариант с панелями.
            </Note>
          )}

          {sizing === 'hours' && (
            <>
              <section>
                <h3 className="type-subtitle">Сколько держать при отключении сети</h3>
                <p className="type-small mt-2 text-graphite-600">
                  Аккумуляторы не кормят весь дом, а держат важные приборы, пока света нет. Блок
                  собирается, как его покупают: 1 аккумулятор на 12 В, 2 на 24 В или 4 на 48 В.
                  Если четырёх не хватит, расчёт честно покажет, на сколько часов их хватает.
                </p>
                <OptionRows
                  ariaLabel="Часы резерва"
                  className="mt-4"
                  options={BACKUP_HOUR_OPTIONS}
                  value={state.backupHours}
                  onChange={state.setBackupHours}
                />
              </section>

              <section>
                <h3 className="type-subtitle">Что должно работать</h3>
                {state.loadMode === 'devices' && state.devices.length > 0 ? (
                  <EssentialDevices />
                ) : (
                  <>
                    <p className="type-small mt-2 text-graphite-600">
                      Средняя мощность приборов, которые нужны при отключении. Холодильник
                      работает с перерывами, поэтому в среднем тянет втрое меньше паспортной
                      мощности.
                    </p>
                    <OptionRows
                      ariaLabel="Мощность важных приборов"
                      className="mt-4"
                      options={ESSENTIAL_OPTIONS}
                      value={state.essentialLoadW}
                      onChange={state.setEssentialLoadW}
                    />
                    <div className="mt-4 max-w-[240px]">
                      <NumberInput
                        label="Или точное значение"
                        suffix="Вт"
                        min={50}
                        max={20000}
                        step={50}
                        value={state.essentialLoadW}
                        onChange={(event) => state.setEssentialLoadW(Number(event.target.value))}
                      />
                    </div>
                  </>
                )}
                {fromDevices && (
                  <p className="type-small mt-3 text-graphite-600">
                    В среднем {num(essentialW, 0)} Вт по отмеченным приборам.
                  </p>
                )}
              </section>
            </>
          )}

          {sizing === 'days' && (
            <section>
              <h3 className="type-subtitle">Сколько держать без солнца</h3>
              <p className="type-small mt-2 text-graphite-600">
                В доме без сети ночью и в пасмурные дни работают только аккумуляторы. Резерв
                считается по самому тяжёлому месяцу — {MONTHS_FULL[profile.peakMonth]}ю с расходом{' '}
                {num(profile.peakDailyKwh, 1)} кВт·ч в сутки, поэтому блок получается крупным и
                забирает большую часть бюджета.
              </p>
              <OptionRows
                ariaLabel="Запас автономности"
                className="mt-4"
                options={AUTONOMY_OPTIONS}
                value={state.autonomyDays}
                onChange={state.setAutonomyDays}
              />
            </section>
          )}

          {sizing !== 'none' ? (
            <section>
              <h3 className="type-subtitle">Тип аккумуляторов</h3>
              <p className="type-small mt-2 text-graphite-600">
                Глубина разряда определяет, во сколько раз номинальная ёмкость больше полезной,
                и вместе с ней — цену блока.
              </p>
              <OptionRows
                ariaLabel="Тип аккумуляторов"
                className="mt-4"
                options={chemistryOptions}
                value={state.chemistry}
                onChange={setChemistry}
              />
            </section>
          ) : (
            <Note level="info">
              Сетевая станция работает без накопителя: излишки уходят в сеть, нехватку она же и
              покрывает. Запас автономности и тип аккумуляторов на расчёт не влияют.
            </Note>
          )}

          <section>
            <h3 className="type-subtitle">Оборудование</h3>
            <p className="type-small mt-2 text-graphite-600">
              По умолчанию модели подбираются из каталога магазина автоматически. Можно выбрать
              свои — расчёт и комплект соберутся из них.
            </p>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <SelectInput
                label="Инвертор"
                value={inverterId ?? ''}
                onChange={(event) =>
                  setInverterId(event.target.value ? Number(event.target.value) : null)
                }
              >
                <option value="">Подобрать автоматически</option>
                {inverterOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {inverterLabel(item)}
                  </option>
                ))}
              </SelectInput>
              {sizing !== 'none' && (
                <SelectInput
                  label="Аккумулятор"
                  value={batteryId ?? ''}
                  onChange={(event) =>
                    setBatteryId(event.target.value ? Number(event.target.value) : null)
                  }
                >
                  <option value="">Подобрать автоматически</option>
                  {batteryOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {batteryLabel(item)}
                    </option>
                  ))}
                </SelectInput>
              )}
            </div>

            {sizing === 'hours' && (
              <div className="mt-7">
                <div className="type-index text-graphite-500">Количество аккумуляторов</div>
                <Segmented
                  ariaLabel="Количество аккумуляторов"
                  className="mt-3"
                  options={[
                    { value: 0, label: 'Авто' },
                    ...countOptions.map((count) => ({ value: count, label: `${count} шт` })),
                  ]}
                  value={batteryCount ?? 0}
                  onChange={(value) => setBatteryCount(value === 0 ? null : value)}
                />
                <p className="type-small mt-3 text-graphite-600">
                  {countOptions.length === 1
                    ? `На шине ${voltage} В аккумуляторы по ${moduleVoltage} В соединяются цепочкой по ${series} шт., поэтому их ровно ${series}. Чтобы поставить 1–2 аккумулятора, выберите инвертор на 12 или 24 В.`
                    : `Шина ${voltage} В: можно поставить ${countOptions.join(', ')} шт. «Авто» подберёт самый дешёвый блок, которого хватит на ${num(state.backupHours, 0)} ч.`}
                </p>
              </div>
            )}
          </section>

          {hasArray && (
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
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Приборы из первого шага с отметкой «нужен при отключении».
 * Мощность резерва — средняя по отмеченным: суточная энергия, разложенная на 24 часа.
 */
function EssentialDevices() {
  const state = useCalculator();

  return (
    <>
      <p className="type-small mt-2 text-graphite-600">
        Отметьте приборы, которые должны работать при отключении. Считается их средняя мощность:
        холодильник на 150 Вт, работающий 8 ч в сутки, в среднем тянет 50 Вт.
      </p>
      <ul className="mt-4 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
        {state.devices.map((device) => {
          const average = (device.power_w * device.hours_per_day * device.quantity) / 24;
          return (
            <li key={device.id}>
              <label
                className={cn(
                  'flex cursor-pointer items-center gap-4 px-1 py-3 transition-colors',
                  device.essential ? 'text-graphite-900' : 'text-graphite-600',
                )}
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--color-green-700,#2f6b45)]"
                  checked={Boolean(device.essential)}
                  onChange={(event) =>
                    state.updateDevice(device.id, { essential: event.target.checked })
                  }
                />
                <span className="flex-1">
                  {device.name}
                  {device.quantity > 1 ? ` × ${device.quantity}` : ''}
                </span>
                <span className="type-small numeric text-graphite-500">
                  ≈ {num(average, 0)} Вт в среднем
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {!state.essentialFromDevices() && (
        <p className="type-small mt-3 text-graphite-500">
          Пока ничего не отмечено — расчёт возьмёт {num(state.essentialLoadW, 0)} Вт.
        </p>
      )}
    </>
  );
}
