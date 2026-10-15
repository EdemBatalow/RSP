'use client';

import { Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Ask, Live, ToolHead } from '@/components/calculator/parts';
import { YearProfile } from '@/components/charts/YearProfile';
import { Button } from '@/components/ui/Button';
import { NumberInput, TextInput } from '@/components/ui/Field';
import { Note, OptionRows, Segmented } from '@/components/ui/Primitives';
import * as api from '@/lib/api';
import { deviceDaily } from '@/lib/calculations';
import { cn } from '@/lib/cn';
import { DAYS_IN_MONTH, HOUSE_PRESETS } from '@/lib/consumption';
import type { LoadMode } from '@/lib/consumption';
import { MONTHS_FULL, num } from '@/lib/format';
import type { AppliancePreset } from '@/lib/types';
import { useCalculator } from '@/store/calculator';

/**
 * Шаг 01 — потребление.
 *
 * Один вопрос и одно доминирующее число. Способ ввода — дело второе, поэтому
 * переключатель стоит над инструментом, а не перед вопросом: сначала человек
 * видит, что от него хотят, и только потом выбирает, как удобнее ответить.
 *
 * Все четыре способа приводят к одному и тому же — расходу по месяцам. Поэтому
 * переключение не теряет введённое и не сбрасывает крупное число.
 */

const MODES: Array<{ value: LoadMode; label: string }> = [
  { value: 'typical', label: 'Типовой дом' },
  { value: 'average', label: 'Среднее за месяц' },
  { value: 'monthly', label: 'По месяцам' },
  { value: 'devices', label: 'По приборам' },
];

export function StepLoad() {
  const state = useCalculator();
  const profile = state.profile();
  const preview = state.preview();
  const [month, setMonth] = useState<number | null>(null);

  return (
    <div className="grid-12 gap-y-10">
      {/* ------------------------------------------------------- вопрос и число */}
      <div className="col-span-12 lg:col-span-5 xl:col-span-4">
        <Ask index="01 · Потребление" question="Сколько электроэнергии потребляет ваш дом?">
          Это единственная величина, которую нельзя угадать за вас: от неё зависит и мощность
          станции, и размер накопителя. Точность до десятка киловатт-часов достаточна.
        </Ask>

        <div className="mt-9">
          <BigInput />
          <div className="type-body mt-5 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-graphite-600">
            <span>
              ≈{' '}
              <Live value={profile.dailyKwh} digits={1} className="numeric text-graphite-900" /> кВт·ч
              в сутки
            </span>
            <span>
              <Live value={profile.annualKwh} className="numeric text-graphite-900" /> кВт·ч за год
            </span>
          </div>

          <input
            type="range"
            min={40}
            max={1400}
            step={10}
            value={Math.min(1400, Math.max(40, Math.round(profile.averageMonthlyKwh)))}
            onChange={(event) => state.setAverageMonthly(Number(event.target.value))}
            aria-label="Среднее потребление за месяц"
            className="mt-7 w-full accent-[var(--color-green-600)]"
          />
          <div className="type-index mt-2 flex justify-between text-graphite-400">
            <span>квартира</span>
            <span>большой дом</span>
          </div>

          {preview.designMonth !== null && (
            <p className="type-small mt-7 border-t border-[var(--rule)] pt-4 text-graphite-600">
              Станция считается по {MONTHS_FULL[preview.designMonth - 1]}ю — в нём расход хуже
              всего сходится с приходом солнца.
            </p>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------ инструмент */}
      <div className="col-span-12 lg:col-span-7 lg:col-start-6 xl:col-span-8 xl:col-start-5">
        <div className="-mx-1 overflow-x-auto px-1 pb-px">
          <Segmented
            ariaLabel="Способ ввода потребления"
            value={state.loadMode}
            onChange={state.setLoadMode}
            options={MODES}
            className="min-w-max"
          />
        </div>

        <div className="mt-7">
          {state.loadMode === 'typical' && <TypicalHouse />}
          {state.loadMode === 'average' && <AverageHint />}
          {state.loadMode === 'monthly' && <MonthlyEditor month={month} onSelect={setMonth} />}
          {state.loadMode === 'devices' && <DeviceList />}
        </div>

        {state.loadMode !== 'monthly' && state.loadMode !== 'average' && (
          <div className="mt-8 border-t border-[var(--rule)] pt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <span className="type-index text-graphite-500">Расход по месяцам</span>
              <span className="type-small text-graphite-500">
                {profile.seasonality > 1.2
                  ? `${MONTHS_FULL[profile.peakMonth]} тяжелее остальных в ${num(profile.seasonality, 1)} раза`
                  : 'расход почти ровный весь год'}
              </span>
            </div>
            <YearProfile
              monthly={profile.monthly}
              height={132}
              designMonth={preview.designMonth}
              className="mt-4"
            />
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- крупный ввод */

/**
 * Главное число экрана — оно же поле ввода. Каретка стоит прямо в нём: править
 * величину логичнее там, где она написана, а не в отдельной строке под ней.
 */
function BigInput() {
  const averageMonthlyKwh = useCalculator((state) => state.averageMonthlyKwh);
  const setAverageMonthly = useCalculator((state) => state.setAverageMonthly);
  const [draft, setDraft] = useState<string | null>(null);

  const shown = draft ?? String(Math.round(averageMonthlyKwh));

  return (
    <div className="flex items-baseline gap-3">
      <input
        value={shown}
        inputMode="numeric"
        aria-label="Среднее потребление, кВт·ч в месяц"
        onChange={(event) => {
          const next = event.target.value.replace(/[^\d]/g, '').slice(0, 5);
          setDraft(next);
          const value = Number(next);
          if (value > 0) setAverageMonthly(value);
        }}
        onBlur={() => setDraft(null)}
        style={{ width: `${Math.max(2, shown.length) + 0.2}ch` }}
        className="type-figure border-b-2 border-[var(--rule)] bg-transparent pb-1 text-green-700 transition-colors focus:border-green-600 focus:outline-none"
      />
      <span className="type-small text-graphite-600">
        кВт·ч
        <br />в месяц
      </span>
    </div>
  );
}

/* -------------------------------------------------------------- типовой дом */

function TypicalHouse() {
  const presetSlug = useCalculator((state) => state.presetSlug);
  const applyPreset = useCalculator((state) => state.applyPreset);

  return (
    <div>
      <p className="type-body max-w-[54ch] text-graphite-600">
        Если под рукой нет квитанций, начните с похожего дома — цифры можно поправить в любой
        момент, крупное число редактируется прямо на месте.
      </p>
      <OptionRows
        ariaLabel="Типовой дом"
        className="mt-5"
        value={presetSlug ?? ''}
        onChange={applyPreset}
        options={HOUSE_PRESETS.map((preset) => ({
          value: preset.slug,
          label: `${preset.title} — ${preset.averageMonthlyKwh} кВт·ч в месяц`,
          hint: preset.hint,
        }))}
      />
      {presetSlug === null && (
        <p className="type-small mt-4 text-graphite-500">
          Значения изменены вручную — типовой дом больше не выбран.
        </p>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- среднее */

function AverageHint() {
  const setLoadMode = useCalculator((state) => state.setLoadMode);

  return (
    <div className="border border-[var(--rule)] bg-paper-0">
      <ToolHead label="Ровный расход" />
      <div className="px-5 py-6">
        <p className="type-body max-w-[56ch] text-graphite-600">
          Расход принимается одинаковым весь год. Этого достаточно для гибридной и сетевой
          станции, где нехватку закрывает сеть.
        </p>
        <p className="type-body mt-4 max-w-[56ch] text-graphite-600">
          Но если зимой дом потребляет заметно больше, чем летом, ровный расход занизит и
          мощность массива, и запас аккумуляторов: тяжёлый месяц совпадает с самым тёмным.
        </p>
        <Button variant="quiet" size="md" className="mt-6" onClick={() => setLoadMode('monthly')}>
          Заполнить по месяцам
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- по месяцам */

function MonthlyEditor({
  month,
  onSelect,
}: {
  month: number | null;
  onSelect: (index: number) => void;
}) {
  // Селектор здесь возвращал бы новый объект на каждый вызов, и подписка
  // считала бы состояние изменившимся бесконечно. Производные величины берём
  // из полного состояния, а не из селектора.
  const state = useCalculator();
  const { monthly, setMonth } = state;
  const preview = state.preview();
  const active = month ?? 0;

  return (
    <div className="border border-[var(--rule)] bg-paper-0">
      <ToolHead label="Расход по месяцам · кВт·ч">
        <span className="type-small text-graphite-500">
          Тяните столбцы или правьте число — стрелками с клавиатуры тоже
        </span>
      </ToolHead>

      <div className="px-5 py-6">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <label className="flex items-baseline gap-3">
            <span className="type-index w-[7.5rem] shrink-0 text-graphite-500">
              {MONTHS_FULL[active]}
            </span>
            <input
              type="number"
              min={0}
              max={30000}
              step={10}
              value={Math.round(monthly[active])}
              onChange={(event) => setMonth(active, Number(event.target.value) || 0)}
              aria-label={`Расход за ${MONTHS_FULL[active]}, кВт·ч`}
              className="numeric h-10 w-28 border-b-2 border-[var(--rule)] bg-transparent px-1 text-right text-[1.375rem] text-graphite-900 focus:border-green-600 focus:outline-none"
            />
            <span className="type-small text-graphite-500">кВт·ч</span>
          </label>

          <span className="type-small text-graphite-500">
            ≈ {num(monthly[active] / DAYS_IN_MONTH[active], 1)} кВт·ч в сутки
          </span>
        </div>

        <YearProfile
          monthly={monthly}
          onChange={setMonth}
          selected={active}
          onSelect={onSelect}
          designMonth={preview.designMonth}
          height={216}
          className="mt-7"
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- по приборам */

function DeviceList() {
  const { devices, addDevice, clearDevices } = useCalculator();
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState({ name: '', power_w: 100, hours_per_day: 2, quantity: 1 });

  return (
    <div className="flex flex-col gap-5">
      <AppliancePicker
        onPick={(preset) =>
          addDevice({
            name: preset.name,
            power_w: preset.power_w,
            hours_per_day: preset.hours_per_day,
            quantity: 1,
            surge_factor: preset.surge_factor,
          })
        }
      />

      {devices.length === 0 ? (
        <div className="flex flex-col items-start gap-4 border border-[var(--rule)] bg-paper-0 px-6 py-10">
          <p className="type-body max-w-[52ch] text-graphite-600">
            Список пуст. Добавьте приборы из справочника — суточный расход сложится сам. Список
            приборов не знает сезонности: расход будет одинаковым весь год.
          </p>
          <Button variant="quiet" size="sm" onClick={() => setCustomOpen(true)}>
            <Plus size={15} />
            Добавить свой прибор
          </Button>
        </div>
      ) : (
        <div className="border border-[var(--rule)] bg-paper-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px]">
              <thead>
                <tr className="border-b border-[var(--rule)]">
                  <th className="type-index px-5 py-3 text-left font-medium text-graphite-500">
                    Прибор
                  </th>
                  <th className="type-index py-3 text-right font-medium text-graphite-500">Вт</th>
                  <th className="type-index py-3 text-right font-medium text-graphite-500">
                    Ч/сут
                  </th>
                  <th className="type-index py-3 text-right font-medium text-graphite-500">Шт</th>
                  <th className="type-index py-3 pr-2 text-right font-medium text-graphite-500">
                    кВт·ч
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {devices.map((device) => (
                  <DeviceRow key={device.id} id={device.id} />
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] bg-paper-50 px-4 py-3">
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setCustomOpen(true)}>
                <Plus size={15} />
                Свой прибор
              </Button>
              <Button variant="ghost" size="sm" onClick={clearDevices}>
                Очистить
              </Button>
            </div>
            <span className="type-small text-graphite-500">{devices.length} в списке</span>
          </div>
        </div>
      )}

      {customOpen && (
        <div className="grid gap-4 border border-[var(--rule)] bg-paper-50 p-5 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end">
          <TextInput
            label="Название"
            value={custom.name}
            onChange={(event) => setCustom({ ...custom, name: event.target.value })}
            placeholder="Например, инкубатор"
          />
          <NumberInput
            label="Вт"
            value={custom.power_w}
            min={1}
            onChange={(event) => setCustom({ ...custom, power_w: Number(event.target.value) || 0 })}
          />
          <NumberInput
            label="Часов"
            value={custom.hours_per_day}
            min={0.1}
            step={0.5}
            onChange={(event) =>
              setCustom({ ...custom, hours_per_day: Number(event.target.value) || 0 })
            }
          />
          <NumberInput
            label="Штук"
            value={custom.quantity}
            min={1}
            onChange={(event) => setCustom({ ...custom, quantity: Number(event.target.value) || 1 })}
          />
          <div className="flex gap-2 pb-0.5">
            <Button
              size="md"
              disabled={!custom.name.trim() || custom.power_w <= 0 || custom.hours_per_day <= 0}
              onClick={() => {
                addDevice({ ...custom, name: custom.name.trim(), surge_factor: 1.5 });
                setCustom({ name: '', power_w: 100, hours_per_day: 2, quantity: 1 });
                setCustomOpen(false);
              }}
            >
              Добавить
            </Button>
            <Button variant="ghost" size="md" onClick={() => setCustomOpen(false)} aria-label="Закрыть">
              <X size={16} />
            </Button>
          </div>
        </div>
      )}

      {devices.length > 0 && (
        <Note level="info">
          Список приборов даёт ещё и пиковую нагрузку — по ней подбирается инвертор. Помесячный
          ввод этого не умеет.
        </Note>
      )}
    </div>
  );
}

function DeviceRow({ id }: { id: string }) {
  const device = useCalculator((state) => state.devices.find((item) => item.id === id));
  const updateDevice = useCalculator((state) => state.updateDevice);
  const removeDevice = useCalculator((state) => state.removeDevice);

  if (!device) return null;

  const cell =
    'numeric h-9 w-full rounded-[var(--radius-xs)] border border-transparent bg-transparent px-2 text-right text-[0.9375rem] text-graphite-800 transition-colors hover:border-[var(--rule)] focus:border-green-600 focus:bg-paper-50 focus:outline-none';

  return (
    <tr className="border-b border-[var(--rule)] last:border-0">
      <td className="py-2 pr-3 pl-3">
        <input
          value={device.name}
          onChange={(event) => updateDevice(id, { name: event.target.value })}
          aria-label="Название прибора"
          className="h-9 w-full rounded-[var(--radius-xs)] border border-transparent bg-transparent px-2 text-[0.9375rem] text-graphite-800 transition-colors hover:border-[var(--rule)] focus:border-green-600 focus:bg-paper-50 focus:outline-none"
        />
      </td>
      <td className="w-24 py-2">
        <input
          type="number"
          min={1}
          max={30000}
          value={device.power_w}
          onChange={(event) => updateDevice(id, { power_w: Number(event.target.value) || 0 })}
          aria-label="Мощность, Вт"
          className={cell}
        />
      </td>
      <td className="w-24 py-2">
        <input
          type="number"
          min={0.1}
          max={24}
          step={0.5}
          value={device.hours_per_day}
          onChange={(event) => updateDevice(id, { hours_per_day: Number(event.target.value) || 0 })}
          aria-label="Часов в сутки"
          className={cell}
        />
      </td>
      <td className="w-20 py-2">
        <input
          type="number"
          min={1}
          max={100}
          value={device.quantity}
          onChange={(event) =>
            updateDevice(id, { quantity: Math.max(1, Number(event.target.value) || 1) })
          }
          aria-label="Количество"
          className={cell}
        />
      </td>
      <td className="numeric w-24 py-2 pr-2 text-right text-[0.9375rem] text-green-700">
        {num(deviceDaily(device), 2)}
      </td>
      <td className="w-12 py-2 pr-2">
        <button
          type="button"
          onClick={() => removeDevice(id)}
          aria-label={`Удалить ${device.name}`}
          className="grid h-8 w-8 place-items-center rounded-[var(--radius-xs)] text-graphite-400 transition-colors hover:bg-critical/10 hover:text-critical"
        >
          <Trash2 size={15} />
        </button>
      </td>
    </tr>
  );
}

function AppliancePicker({ onPick }: { onPick: (preset: AppliancePreset) => void }) {
  const [presets, setPresets] = useState<AppliancePreset[]>([]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .getAppliances()
      .then(setPresets)
      .catch(() => setPresets([]));
  }, []);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const grouped = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? presets.filter((preset) => preset.name.toLowerCase().includes(needle))
      : presets;

    const map = new Map<string, AppliancePreset[]>();
    for (const preset of filtered) {
      const list = map.get(preset.category) ?? [];
      list.push(preset);
      map.set(preset.category, list);
    }
    return [...map.entries()];
  }, [presets, query]);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-graphite-400"
        />
        <input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Найти прибор — холодильник, насос, котёл…"
          aria-label="Поиск прибора"
          className="h-12 w-full rounded-[var(--radius-md)] border border-[var(--rule)] bg-paper-0 pr-4 pl-11 text-graphite-900 placeholder:text-graphite-400 transition-colors hover:border-[var(--rule-strong)] focus:border-green-600 focus:shadow-[inset_0_-2px_0_0_var(--color-green-600)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Очистить поиск"
            className="absolute top-1/2 right-3 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-[var(--radius-xs)] text-graphite-400 hover:bg-paper-200 hover:text-graphite-700"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && grouped.length > 0 && (
        <div className="absolute z-30 mt-2 max-h-96 w-full overflow-y-auto rounded-[var(--radius-md)] border border-[var(--rule-strong)] bg-paper-0 p-2 shadow-[var(--lift)]">
          {grouped.map(([category, items]) => (
            <div key={category} className="mb-1 last:mb-0">
              <div className="type-index px-2.5 py-2 text-graphite-500">{category}</div>
              {items.map((preset) => (
                <button
                  key={preset.slug}
                  type="button"
                  onClick={() => {
                    onPick(preset);
                    setQuery('');
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-4 rounded-[var(--radius-sm)] px-2.5 py-2.5 text-left transition-colors',
                    'hover:bg-paper-200',
                  )}
                >
                  <span className="text-[0.9375rem] text-graphite-800">{preset.name}</span>
                  <span className="numeric shrink-0 text-[0.8125rem] text-graphite-500">
                    {preset.power_w} Вт · {num(preset.hours_per_day, 1)} ч
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
