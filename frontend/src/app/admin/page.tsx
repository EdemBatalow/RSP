'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Pencil, Plus, Trash2, X } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { PageHead } from '@/components/ui/PageHead';
import { NumberInput, SelectInput, TextInput } from '@/components/ui/Field';
import { Note, Tag, Segmented, Spinner } from '@/components/ui/Primitives';
import * as api from '@/lib/api';
import { cn } from '@/lib/cn';
import { money, num } from '@/lib/format';
import type { Battery, Inverter, SolarPanel } from '@/lib/types';
import { useAuth } from '@/store/auth';

type Kind = 'panels' | 'inverters' | 'batteries';
type Item = SolarPanel | Inverter | Battery;

interface FieldSpec {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select';
  suffix?: string;
  options?: Array<{ value: string; label: string }>;
  step?: number;
  required?: boolean;
}

const FIELDS: Record<Kind, FieldSpec[]> = {
  panels: [
    { key: 'name', label: 'Название', type: 'text', required: true },
    { key: 'manufacturer', label: 'Производитель', type: 'text', required: true },
    { key: 'power_w', label: 'Мощность', type: 'number', suffix: 'Вт', required: true },
    { key: 'width_mm', label: 'Ширина', type: 'number', suffix: 'мм', required: true },
    { key: 'height_mm', label: 'Высота', type: 'number', suffix: 'мм', required: true },
    { key: 'cell_type', label: 'Тип ячейки', type: 'text' },
    { key: 'weight_kg', label: 'Масса', type: 'number', suffix: 'кг', step: 0.1 },
    { key: 'price', label: 'Цена', type: 'number', suffix: '₽', required: true },
    { key: 'product_url', label: 'Ссылка на товар', type: 'text' },
  ],
  inverters: [
    { key: 'name', label: 'Название', type: 'text', required: true },
    { key: 'manufacturer', label: 'Производитель', type: 'text', required: true },
    {
      key: 'type',
      label: 'Тип',
      type: 'select',
      required: true,
      options: [
        { value: 'hybrid', label: 'Гибридный' },
        { value: 'off_grid', label: 'Автономный' },
        { value: 'on_grid', label: 'Сетевой' },
      ],
    },
    { key: 'power_w', label: 'Мощность', type: 'number', suffix: 'Вт', required: true },
    { key: 'peak_power_w', label: 'Пиковая мощность', type: 'number', suffix: 'Вт' },
    {
      key: 'battery_voltage',
      label: 'Напряжение АКБ',
      type: 'select',
      options: [
        { value: '', label: 'нет' },
        { value: '12', label: '12 В' },
        { value: '24', label: '24 В' },
        { value: '48', label: '48 В' },
      ],
    },
    { key: 'mppt_count', label: 'Число MPPT', type: 'number' },
    { key: 'max_pv_power_w', label: 'Максимум PV', type: 'number', suffix: 'Вт' },
    { key: 'charge_current_a', label: 'Ток заряда', type: 'number', suffix: 'А' },
    { key: 'efficiency', label: 'КПД', type: 'number', suffix: '%', step: 0.1 },
    { key: 'price', label: 'Цена', type: 'number', suffix: '₽', required: true },
    { key: 'product_url', label: 'Ссылка на товар', type: 'text' },
  ],
  batteries: [
    { key: 'name', label: 'Название', type: 'text', required: true },
    { key: 'manufacturer', label: 'Производитель', type: 'text', required: true },
    {
      key: 'type',
      label: 'Тип',
      type: 'select',
      required: true,
      options: [
        { value: 'AGM', label: 'AGM' },
        { value: 'GEL', label: 'GEL' },
        { value: 'LiFePO4', label: 'LiFePO4' },
      ],
    },
    { key: 'capacity_ah', label: 'Ёмкость', type: 'number', suffix: 'А·ч', required: true },
    {
      key: 'voltage',
      label: 'Напряжение',
      type: 'select',
      required: true,
      options: [
        { value: '12', label: '12 В' },
        { value: '24', label: '24 В' },
        { value: '48', label: '48 В' },
      ],
    },
    { key: 'dod', label: 'Глубина разряда', type: 'number', step: 0.05, required: true },
    { key: 'cycles', label: 'Ресурс', type: 'number', suffix: 'циклов' },
    { key: 'price', label: 'Цена', type: 'number', suffix: '₽', required: true },
    { key: 'product_url', label: 'Ссылка на товар', type: 'text' },
  ],
};

const DEFAULTS: Record<Kind, Record<string, unknown>> = {
  panels: { name: '', manufacturer: '', power_w: 550, width_mm: 1134, height_mm: 2278, price: 0, is_active: true },
  inverters: { name: '', manufacturer: '', type: 'hybrid', power_w: 5000, price: 0, is_active: true },
  batteries: { name: '', manufacturer: '', type: 'AGM', capacity_ah: 100, voltage: 12, dod: 0.5, price: 0, is_active: true },
};

const NUMERIC_KEYS = new Set([
  'power_w', 'width_mm', 'height_mm', 'weight_kg', 'price', 'peak_power_w', 'battery_voltage',
  'mppt_count', 'max_pv_power_w', 'charge_current_a', 'efficiency', 'capacity_ah', 'voltage',
  'dod', 'cycles',
]);

function ItemDialog({
  kind,
  item,
  onClose,
  onSaved,
}: {
  kind: Kind;
  item: Item | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(
    item ? { ...(item as unknown as Record<string, unknown>) } : { ...DEFAULTS[kind] },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);

    const payload: Record<string, unknown> = {};
    for (const field of FIELDS[kind]) {
      const raw = values[field.key];
      if (raw === '' || raw === undefined || raw === null) {
        if (field.required) {
          setError(`Заполните поле «${field.label}»`);
          setSaving(false);
          return;
        }
        payload[field.key] = null;
        continue;
      }
      payload[field.key] = NUMERIC_KEYS.has(field.key) ? Number(raw) : raw;
    }
    payload.is_active = values.is_active ?? true;

    try {
      if (item) await api.adminUpdate(kind, item.id, payload);
      else await api.adminCreate(kind, { ...payload, slug: String(payload.name) });
      onSaved();
      onClose();
    } catch (caught) {
      setError(caught instanceof api.ApiError ? caught.message : 'Не удалось сохранить позицию.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-60 flex items-end justify-center bg-graphite-800/40 backdrop-blur-sm sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-[var(--radius-xl)] border border-[var(--rule-strong)] bg-paper-0 sm:rounded-[var(--radius-xl)]"
      >
        <header className="flex items-center justify-between gap-4 border-b border-[var(--rule)] px-6 py-5">
          <h3 className="type-subtitle">{item ? 'Изменить позицию' : 'Новая позиция'}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="grid h-9 w-9 place-items-center rounded-[var(--radius-sm)] text-graphite-500 hover:bg-paper-200 hover:text-graphite-900"
          >
            <X size={17} />
          </button>
        </header>

        <div className="grid flex-1 gap-4 overflow-y-auto p-6 sm:grid-cols-2">
          {FIELDS[kind].map((field) => {
            const value = values[field.key];
            const setValue = (next: unknown) => setValues({ ...values, [field.key]: next });

            if (field.type === 'select') {
              return (
                <SelectInput
                  key={field.key}
                  label={field.label}
                  value={String(value ?? '')}
                  onChange={(event) => setValue(event.target.value)}
                >
                  {field.options?.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SelectInput>
              );
            }

            if (field.type === 'number') {
              return (
                <NumberInput
                  key={field.key}
                  label={field.label}
                  suffix={field.suffix}
                  step={field.step}
                  value={value === null || value === undefined ? '' : String(value)}
                  onChange={(event) => setValue(event.target.value)}
                />
              );
            }

            return (
              <TextInput
                key={field.key}
                label={field.label}
                className={field.key === 'product_url' || field.key === 'name' ? 'sm:col-span-2' : ''}
                value={value === null || value === undefined ? '' : String(value)}
                onChange={(event) => setValue(event.target.value)}
              />
            );
          })}

          <label className="flex items-center gap-3 sm:col-span-2">
            <input
              type="checkbox"
              checked={Boolean(values.is_active ?? true)}
              onChange={(event) => setValues({ ...values, is_active: event.target.checked })}
              className="h-4 w-4 accent-[#16a34a]"
            />
            <span className="text-[0.9375rem] text-graphite-700">Позиция активна и участвует в подборе</span>
          </label>

          {error && (
            <div className="sm:col-span-2">
              <Note level="danger">{error}</Note>
            </div>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-[var(--rule)] px-6 py-4">
          <Button type="button" variant="ghost" size="md" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" size="md" disabled={saving}>
            {saving && <Spinner />}
            Сохранить
          </Button>
        </footer>
      </form>
    </div>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const { user, ready, hydrate } = useAuth();

  const [kind, setKind] = useState<Kind>('panels');
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ open: boolean; item: Item | null }>({
    open: false,
    item: null,
  });
  const [stats, setStats] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const loader =
        kind === 'panels' ? api.getPanels : kind === 'inverters' ? api.getInverters : api.getBatteries;
      setItems((await loader(true)) as Item[]);
      setError(null);
    } catch (caught) {
      setError(caught instanceof api.ApiError ? caught.message : 'Не удалось загрузить справочник.');
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login?next=/admin');
      return;
    }
    load();
    api.adminStats().then(setStats).catch(() => setStats(null));
  }, [ready, user, router, load]);

  const toggleActive = async (item: Item) => {
    await api.adminUpdate(kind, item.id, { is_active: !item.is_active });
    load();
  };

  const remove = async (item: Item) => {
    if (!window.confirm(`Удалить «${item.name}»? Действие необратимо.`)) return;
    try {
      await api.adminDelete(kind, item.id);
      load();
    } catch (caught) {
      setError(caught instanceof api.ApiError ? caught.message : 'Не удалось удалить позицию.');
    }
  };

  const describe = (item: Item): string => {
    if (kind === 'panels') {
      const panel = item as SolarPanel;
      return `${panel.power_w} Вт · ${num(panel.efficiency, 1)} % · ${panel.width_mm}×${panel.height_mm} мм · ${num(panel.price_per_watt, 2)} ₽/Вт`;
    }
    if (kind === 'inverters') {
      const inverter = item as Inverter;
      const type =
        inverter.type === 'hybrid' ? 'гибридный' : inverter.type === 'off_grid' ? 'автономный' : 'сетевой';
      return `${num(inverter.power_w / 1000, 1)} кВт · ${type} · ${inverter.battery_voltage ? `${inverter.battery_voltage} В` : 'без АКБ'}`;
    }
    const battery = item as Battery;
    return `${battery.type} · ${battery.capacity_ah} А·ч · ${battery.voltage} В · DoD ${num(battery.dod * 100, 0)} %`;
  };

  if (!ready || (loading && items.length === 0 && !error)) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <Spinner className="h-6 w-6 text-graphite-400" />
      </div>
    );
  }

  return (
    <div className="pt-28 pb-24 md:pt-36">
      <div className="shell">
        <PageHead
          index="Каталог"
          label="Справочник"
          title={['Оборудование']}
          description="Каталог, на основе которого работает подбор. Цены и ссылки ведут на комфортныйдом82.рф."
          actions={
            <Button size="md" onClick={() => setDialog({ open: true, item: null })}>
              <Plus size={16} />
              Добавить позицию
            </Button>
          }
        />

        {stats && (
          <div className="mt-8 flex flex-wrap gap-2">
            {[
              ['Панелей', stats.panels],
              ['Инверторов', stats.inverters],
              ['Аккумуляторов', stats.batteries],
              ['Проектов', stats.projects],
              ['Пользователей', stats.users],
            ].map(([label, value]) => (
              <Tag key={label as string}>
                {label}: <span className="numeric ml-1 text-graphite-800">{value as number}</span>
              </Tag>
            ))}
          </div>
        )}

        <div className="mt-8">
          <Segmented
            ariaLabel="Раздел справочника"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'panels', label: 'Панели' },
              { value: 'inverters', label: 'Инверторы' },
              { value: 'batteries', label: 'Аккумуляторы' },
            ]}
          />
        </div>

        {error && (
          <Note level="danger" className="mt-6">
            {error}
          </Note>
        )}

        {items.length === 0 ? (
          <div className="panel mt-8 px-6 py-16 text-center text-graphite-500">
            Справочник пуст. Добавьте первую позицию или выполните{' '}
            <code className="numeric text-graphite-700">python -m app.db.seed</code> на бэкенде.
          </div>
        ) : (
          <ul className="panel mt-8 divide-y divide-[var(--rule)] overflow-hidden">
            {items.map((item) => (
              <li
                key={item.id}
                className={cn(
                  'flex flex-wrap items-center gap-4 px-5 py-4 transition-colors hover:bg-paper-50',
                  !item.is_active && 'opacity-50',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[0.9375rem] text-graphite-900">{item.name}</span>
                    {!item.is_active && <Tag>Скрыта</Tag>}
                  </div>
                  <div className="mt-1 truncate text-[0.8125rem] text-graphite-500">{describe(item)}</div>
                </div>

                <span className="numeric w-28 text-right text-[0.9375rem] text-graphite-800">
                  {money(item.price)}
                </span>

                <div className="flex items-center gap-1">
                  {item.product_url && (
                    <a
                      href={item.product_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Открыть карточку товара"
                      className="grid h-8 w-8 place-items-center rounded-[var(--radius-xs)] text-graphite-400 transition-colors hover:bg-paper-200 hover:text-green-700"
                    >
                      <ExternalLink size={14} />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleActive(item)}
                    title={item.is_active ? 'Скрыть из подбора' : 'Вернуть в подбор'}
                    className="rounded-[var(--radius-xs)] px-2.5 py-1.5 text-[0.75rem] text-graphite-500 transition-colors hover:bg-paper-200 hover:text-graphite-800"
                  >
                    {item.is_active ? 'Скрыть' : 'Вернуть'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDialog({ open: true, item })}
                    title="Изменить"
                    className="grid h-8 w-8 place-items-center rounded-[var(--radius-xs)] text-graphite-400 transition-colors hover:bg-paper-200 hover:text-graphite-800"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(item)}
                    title="Удалить"
                    className="grid h-8 w-8 place-items-center rounded-[var(--radius-xs)] text-graphite-400 transition-colors hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {dialog.open && (
        <ItemDialog
          kind={kind}
          item={dialog.item}
          onClose={() => setDialog({ open: false, item: null })}
          onSaved={load}
        />
      )}
    </div>
  );
}
