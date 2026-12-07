'use client';

import { MapPin, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Ask, Row, ToolHead } from '@/components/calculator/parts';
import { NumberInput } from '@/components/ui/Field';
import { Note, OptionRows, Spinner, Tag } from '@/components/ui/Primitives';
import * as api from '@/lib/api';
import { cn } from '@/lib/cn';
import { annualPsh } from '@/lib/calculations';
import { MONTHS_SHORT, num } from '@/lib/format';
import type { Region } from '@/lib/types';
import { useCalculator } from '@/store/calculator';

/**
 * Шаг 02 — где стоит дом.
 *
 * Широта задаёт и приход солнца, и оптимальный угол панелей, поэтому шаг короткий,
 * но не проходной: как только место выбрано, сервер отдаёт помесячный приход, и
 * человек сразу видит, с чем ему предстоит работать.
 */

const PANEL_OPTIONS: Array<{ value: 'panels' | 'backup'; label: string; hint: string }> = [
  {
    value: 'panels',
    label: 'С солнечными панелями',
    hint: 'Станция на крыше или участке: снижает счёт и держит дом при отключениях.',
  },
  {
    value: 'backup',
    label: 'Без панелей — резервное питание',
    hint: 'Квартира или дом без места под панели: инвертор и аккумуляторы заряжаются от сети и держат важные приборы, пока света нет.',
  },
];

const SOURCE_LABEL: Record<string, string> = {
  nasa: 'NASA POWER',
  cache: 'NASA POWER, из кэша',
  model: 'климатическая модель',
};

export function StepPlace() {
  const state = useCalculator();
  const [manual, setManual] = useState(!state.regionSlug);

  // Данные по точке нужны уже здесь: иначе следующий шаг открывается пустым.
  const { tiltData, tiltLoading, loadTilt } = state;
  const placed = state.hasPlace();
  useEffect(() => {
    if (placed && !tiltData && !tiltLoading) void loadTilt();
  }, [placed, tiltData, tiltLoading, loadTilt]);

  const tilt = tiltData;
  const monthly = tilt?.monthly_ghi ?? null;
  const peak = monthly ? Math.max(...monthly) : 1;

  return (
    <div className="grid-12 gap-y-10">
      <div className="col-span-12 lg:col-span-5 xl:col-span-4">
        <Ask index="02 · Дом" question="Где стоит дом?">
          Приход солнечной энергии зависит от широты и климата точки. Достаточно ближайшего
          города — разница внутри района на расчёт не влияет.
        </Ask>

        <div className="mt-9 flex flex-col gap-4">
          {!manual ? (
            <>
              <RegionPicker />
              <button
                type="button"
                onClick={() => setManual(true)}
                className="type-small self-start text-green-700 underline-offset-4 transition-colors hover:text-green-800 hover:underline"
              >
                Задать координаты вручную
              </button>
            </>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberInput
                  label="Широта"
                  suffix="°"
                  step={0.01}
                  value={state.latitude ?? ''}
                  onChange={(event) =>
                    state.setCoordinates(Number(event.target.value) || 0, state.longitude ?? 0)
                  }
                />
                <NumberInput
                  label="Долгота"
                  suffix="°"
                  step={0.01}
                  value={state.longitude ?? ''}
                  onChange={(event) =>
                    state.setCoordinates(state.latitude ?? 0, Number(event.target.value) || 0)
                  }
                />
              </div>
              <button
                type="button"
                onClick={() => setManual(false)}
                className="type-small self-start text-green-700 underline-offset-4 transition-colors hover:text-green-800 hover:underline"
              >
                Выбрать из списка городов
              </button>
            </>
          )}

          {state.latitude !== null && state.longitude !== null && (
            <p className="type-small flex items-center gap-2 text-graphite-500">
              <MapPin size={14} className="shrink-0" />
              Расчётная точка {num(state.latitude, 2)}°, {num(state.longitude, 2)}°
            </p>
          )}
        </div>

        <section className="mt-10 border-t border-[var(--rule)] pt-6">
          <h3 className="type-subtitle">Солнечные панели</h3>
          <OptionRows
            ariaLabel="Солнечные панели"
            className="mt-4"
            options={PANEL_OPTIONS}
            value={state.systemType === 'backup' ? 'backup' : 'panels'}
            onChange={(value) => {
              if (value === 'backup') state.setSystemType('backup');
              else if (state.systemType === 'backup') state.setSystemType('hybrid');
            }}
          />
        </section>
      </div>

      <div className="col-span-12 lg:col-span-7 lg:col-start-6 xl:col-span-8 xl:col-start-5">
        <div className="border border-[var(--rule)] bg-paper-0">
          <ToolHead label="Солнечный ресурс точки">
            {state.tiltLoading ? (
              <Spinner className="text-graphite-400" />
            ) : (
              tilt && <Tag tone="cyan">{SOURCE_LABEL[tilt.insolation_source] ?? 'модель'}</Tag>
            )}
          </ToolHead>

          {tilt && monthly ? (
            <div className="px-5 py-6">
              <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
                <div>
                  <div className="type-index text-graphite-500">Приход на горизонталь</div>
                  <div className="type-figure-sm mt-2 flex items-baseline gap-2 text-cyan-700">
                    {num(tilt.annual_ghi)}
                    <span className="type-small font-normal text-graphite-500">
                      кВт·ч/м² в год
                    </span>
                  </div>
                </div>
                <div>
                  <div className="type-index text-graphite-500">Солнечных часов в сутки</div>
                  <div className="numeric mt-2 text-[1.75rem] leading-none text-graphite-900">
                    {num(annualPsh(monthly), 2)}
                  </div>
                </div>
              </div>

              <div className="mt-8 flex items-end gap-1" aria-hidden>
                {monthly.map((value, index) => (
                  <div key={index} className="flex flex-1 flex-col items-center gap-2">
                    <div
                      className="w-full rounded-t-[2px] bg-cyan-400"
                      style={{
                        height: `${Math.max(3, (value / peak) * 92)}px`,
                        opacity: 0.5 + (value / peak) * 0.5,
                      }}
                    />
                    <span className="type-index text-[0.5625rem] tracking-[0.04em] text-graphite-500">
                      {MONTHS_SHORT[index]}
                    </span>
                  </div>
                ))}
              </div>
              <p className="type-small mt-3 text-graphite-500">
                Среднесуточный приход по месяцам, кВт·ч/м². Летний максимум выше зимнего в{' '}
                {num(Math.max(...monthly) / Math.max(0.01, Math.min(...monthly)), 1)} раза — это
                и определяет, что зима считается отдельно.
              </p>

              <dl className="mt-7 border-t border-[var(--rule)] pt-3">
                <Row term="Широта" value={`${num(tilt.latitude, 2)}°`} />
                <Row
                  term="Оптимальный угол панелей"
                  value={`${num(tilt.optimal_year, 1)}°`}
                  note={`зимой ${num(tilt.optimal_winter, 0)}°, летом ${num(tilt.optimal_summer, 0)}°`}
                />
                <Row
                  term="Населённый пункт"
                  value={tilt.location_name ?? state.regionName ?? 'по координатам'}
                />
              </dl>
            </div>
          ) : (
            <div className="flex items-center gap-3 px-5 py-14 text-graphite-500">
              {state.tiltLoading ? (
                <>
                  <Spinner /> Запрашиваем приход солнца для этой точки…
                </>
              ) : (
                'Выберите город или укажите координаты.'
              )}
            </div>
          )}
        </div>

        {state.error && (
          <Note level="danger" className="mt-5">
            {state.error}
          </Note>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------- выбор населённого пункта */

function RegionPicker() {
  const regionName = useCalculator((state) => state.regionName);
  const setRegion = useCalculator((state) => state.setRegion);
  const [regions, setRegions] = useState<Region[]>([]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .getRegions()
      .then(setRegions)
      .catch(() => setRegions([]));
  }, []);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return regions;
    return regions.filter(
      (region) =>
        region.name.toLowerCase().includes(needle) || region.area.toLowerCase().includes(needle),
    );
  }, [regions, query]);

  return (
    <div ref={containerRef} className="relative">
      <span className="type-index text-graphite-500">Город или населённый пункт</span>
      <div className="relative mt-2">
        <Search
          size={16}
          className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-graphite-400"
        />
        <input
          value={open ? query : (regionName ?? '')}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => {
            setQuery('');
            setOpen(true);
          }}
          placeholder="Начните вводить название"
          aria-label="Город или населённый пункт"
          className={cn(
            'h-12 w-full rounded-[var(--radius-md)] border border-[var(--rule)] bg-paper-0 pr-4 pl-11',
            'text-graphite-900 placeholder:text-graphite-400 transition-colors',
            'hover:border-[var(--rule-strong)] focus:border-green-600 focus:shadow-[inset_0_-2px_0_0_var(--color-green-600)] focus:outline-none',
          )}
        />
      </div>

      {open && filtered.length > 0 && (
        <div className="absolute z-30 mt-2 max-h-80 w-full overflow-y-auto rounded-[var(--radius-md)] border border-[var(--rule-strong)] bg-paper-0 p-2 shadow-[var(--lift)]">
          {filtered.map((region) => (
            <button
              key={region.slug}
              type="button"
              onClick={() => {
                setRegion(region.slug, region.name, region.latitude, region.longitude);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-4 rounded-[var(--radius-sm)] px-3 py-2.5 text-left transition-colors hover:bg-paper-200"
            >
              <span className="text-[0.9375rem] text-graphite-800">{region.name}</span>
              <span className="type-small shrink-0 text-graphite-500">{region.area}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
