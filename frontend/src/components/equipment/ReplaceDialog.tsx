'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { ProductImage } from '@/components/equipment/ProductImage';
import { Spinner } from '@/components/ui/Primitives';
import * as api from '@/lib/api';
import { cn } from '@/lib/cn';
import { money, num } from '@/lib/format';
import type { Battery, Inverter, SolarPanel } from '@/lib/types';
import type { ComponentKind } from '@/store/calculator';

/**
 * Замена модели.
 *
 * Каталог открывается поверх системы и только на время выбора: разбираться в
 * справочнике — не задача пользователя, задача — получить работающую станцию.
 * Поэтому список отсортирован так, чтобы первым шло подходящее, а фильтры
 * сведены к двум — производитель и то, что для этого типа оборудования
 * действительно решает.
 */

type Item = SolarPanel | Inverter | Battery;

const TITLES: Record<ComponentKind, string> = {
  panels: 'Другая солнечная панель',
  inverter: 'Другой инвертор',
  batteries: 'Другой аккумулятор',
};

const HINTS: Record<ComponentKind, string> = {
  panels: 'Мощнее модуль — меньше штук и меньше креплений при той же мощности массива.',
  inverter: 'Аппарат должен принимать массив по входу PV и держать пусковые токи.',
  batteries: 'Сравнивайте не ёмкость, а цену полезного киловатт-часа: её задаёт глубина разряда.',
};

export function ReplaceDialog({
  kind,
  currentId,
  onClose,
  onPick,
}: {
  kind: ComponentKind;
  currentId: number | null;
  onClose: () => void;
  onPick: (id: number) => void;
}) {
  const reduced = useReducedMotion();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [maker, setMaker] = useState<string>('');
  const [band, setBand] = useState<string>('');

  useEffect(() => {
    const loader =
      kind === 'panels' ? api.getPanels : kind === 'inverter' ? api.getInverters : api.getBatteries;
    loader()
      .then((data) => setItems(data as Item[]))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [kind]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const makers = useMemo(
    () => [...new Set(items.map((item) => item.manufacturer))].sort(),
    [items],
  );

  const bands = useMemo(() => bandsFor(kind, items), [kind, items]);

  const visible = useMemo(() => {
    let list = items;
    if (maker) list = list.filter((item) => item.manufacturer === maker);
    if (band) list = list.filter((item) => bandOf(kind, item) === band);
    return list;
  }, [items, maker, band, kind]);

  return (
    <div
      className="fixed inset-0 z-60 flex items-end justify-center bg-graphite-900/45 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={TITLES[kind]}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, y: reduced ? 0 : 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : { duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col border border-[var(--rule-strong)] bg-paper-0 shadow-[var(--lift)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--rule)] px-5 py-4">
          <div>
            <h3 className="type-title">{TITLES[kind]}</h3>
            <p className="type-small mt-1 max-w-[52ch] text-graphite-600">{HINTS[kind]}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-sm)] text-graphite-500 transition-colors hover:bg-paper-200 hover:text-graphite-900"
          >
            <X size={17} />
          </button>
        </header>

        {/* Фильтры — тонкая полоса, а не панель: они помогают, но не главные. */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-[var(--rule)] px-5 py-3">
          <Filter
            label="Производитель"
            value={maker}
            options={makers}
            onChange={setMaker}
            allLabel="все"
          />
          {bands.length > 1 && (
            <Filter
              label={BAND_LABEL[kind]}
              value={band}
              options={bands}
              onChange={setBand}
              allLabel="любая"
            />
          )}
          <span className="type-small ml-auto text-graphite-500">
            {visible.length} из {items.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-3 py-20 text-graphite-500">
              <Spinner /> Загружаем справочник…
            </div>
          ) : visible.length === 0 ? (
            <p className="py-20 text-center text-graphite-500">
              Под эти условия в каталоге ничего нет.
            </p>
          ) : (
            <ul>
              {visible.map((item) => {
                const active = item.id === currentId;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onPick(item.id)}
                      className={cn(
                        'flex w-full items-center gap-4 border-b border-[var(--rule)] px-5 py-3.5 text-left transition-colors',
                        active ? 'bg-green-50' : 'hover:bg-paper-100',
                      )}
                    >
                      <ProductImage
                        kind={kind}
                        src={item.image_url}
                        alt={item.name}
                        className="h-12 w-12 shrink-0"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[0.9375rem] text-graphite-900">
                            {item.name}
                          </span>
                          {active && <Check size={14} className="shrink-0 text-green-700" />}
                        </span>
                        <span className="type-small mt-1 block truncate text-graphite-500">
                          {describe(kind, item)}
                        </span>
                      </span>
                      <span className="numeric shrink-0 text-right text-[0.875rem] text-graphite-800">
                        {money(item.price)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ фильтры */

const BAND_LABEL: Record<ComponentKind, string> = {
  panels: 'Мощность',
  inverter: 'Мощность',
  batteries: 'Ёмкость',
};

function bandOf(kind: ComponentKind, item: Item): string {
  if (kind === 'panels') {
    const power = (item as SolarPanel).power_w;
    if (power < 300) return 'до 300 Вт';
    if (power < 450) return '300–450 Вт';
    if (power < 550) return '450–550 Вт';
    return 'от 550 Вт';
  }
  if (kind === 'inverter') {
    const power = (item as Inverter).power_w;
    if (power < 3000) return 'до 3 кВт';
    if (power < 6000) return '3–6 кВт';
    return 'от 6 кВт';
  }
  const capacity = (item as Battery).capacity_ah;
  if (capacity < 100) return 'до 100 А·ч';
  if (capacity < 200) return '100–200 А·ч';
  return 'от 200 А·ч';
}

function bandsFor(kind: ComponentKind, items: Item[]): string[] {
  const order =
    kind === 'panels'
      ? ['до 300 Вт', '300–450 Вт', '450–550 Вт', 'от 550 Вт']
      : kind === 'inverter'
        ? ['до 3 кВт', '3–6 кВт', 'от 6 кВт']
        : ['до 100 А·ч', '100–200 А·ч', 'от 200 А·ч'];
  const present = new Set(items.map((item) => bandOf(kind, item)));
  return order.filter((value) => present.has(value));
}

function Filter({
  label,
  value,
  options,
  onChange,
  allLabel,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  allLabel: string;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="type-index text-graphite-500">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="type-small h-8 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--rule)] bg-paper-0 px-2 text-graphite-800 transition-colors hover:border-[var(--rule-strong)] focus:border-green-600 focus:outline-none"
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function describe(kind: ComponentKind, item: Item): string {
  if (kind === 'panels') {
    const panel = item as SolarPanel;
    return `${panel.power_w} Вт · КПД ${num(panel.efficiency, 1)} % · ${num(panel.area_m2, 2)} м² · ${num(panel.price_per_watt, 2)} ₽/Вт`;
  }
  if (kind === 'inverter') {
    const inverter = item as Inverter;
    return [
      `${num(inverter.power_w / 1000, 1)} кВт`,
      inverter.max_pv_power_w ? `вход PV до ${num(inverter.max_pv_power_w / 1000, 1)} кВт` : null,
      inverter.battery_voltage ? `шина ${inverter.battery_voltage} В` : 'без АКБ',
      inverter.mppt_count ? `${inverter.mppt_count} MPPT` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const battery = item as Battery;
  const usable = battery.nominal_kwh * battery.dod;
  return `${battery.type} · ${battery.capacity_ah} А·ч · ${battery.voltage} В · ${num(usable, 2)} кВт·ч полезной · ${num(battery.price / Math.max(usable, 0.01))} ₽/кВт·ч`;
}
