'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Check, Grid3x3, Printer, Save } from 'lucide-react';

import { Live, Row, StepIndex } from '@/components/calculator/parts';
import { Button } from '@/components/ui/Button';
import { Note, Tag } from '@/components/ui/Primitives';
import * as api from '@/lib/api';
import { cn } from '@/lib/cn';
import { derivation } from '@/lib/derivation';
import { MONTHS_FULL, money, moneyShort, num, panelsWord, percent } from '@/lib/format';
import type { CalculationResult } from '@/lib/types';
import { useAuth } from '@/store/auth';
import { STEP_ROOF, useCalculator } from '@/store/calculator';

/**
 * Recharts нужен только здесь, и тянуть его в общий бандл сценария незачем:
 * пока идёт сборка станции, модуль успевает подгрузиться фоном.
 */
const EnergyYear = dynamic(
  () => import('@/components/charts/EnergyYear').then((module) => module.EnergyYear),
  {
    ssr: false,
    loading: () => <div className="h-[356px] w-full animate-pulse bg-paper-200/60" />,
  },
);

/**
 * Шаг 06 — результат.
 *
 * Одно доминирующее число, вокруг него — то, из чего оно получилось, и то, что
 * из него следует. Никаких десяти одинаковых карточек: иерархия держится
 * размером, а не рамками, и всё вторичное живёт в таблицах и графиках.
 */

export function StepResult({ result }: { result: CalculationResult }) {
  const router = useRouter();
  const { user } = useAuth();
  const state = useCalculator();
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const { array, battery, inverter, generation, budget, consumption, tilt, system, economics } =
    result;
  const chain = derivation(result);
  // Резервное питание: панелей нет, главная величина — часы работы при отключении сети.
  const hasArray = array.panel_count > 0;
  const backupHours = battery.backup_hours_actual ?? null;
  const reserveNote =
    battery.sizing === 'hours' && backupHours !== null
      ? `резерв ${num(backupHours, 1)} ч при ${num(battery.essential_load_w ?? 0, 0)} Вт`
      : `автономия ${num(battery.autonomy_days, 0)} сут`;

  const handleSave = async () => {
    if (!user) {
      router.push('/login?next=/calculator');
      return;
    }
    setSaving('saving');
    setSaveError(null);
    try {
      const payload = {
        title: hasArray
          ? `${result.location.name ?? 'Объект'} — ${num(array.power_kw, 2)} кВт`
          : `${result.location.name ?? 'Объект'} — резерв ${num(backupHours ?? 0, 1)} ч`,
        input_data: {
          loadMode: state.loadMode,
          presetSlug: state.presetSlug,
          averageMonthlyKwh: state.averageMonthlyKwh,
          monthly: state.monthly,
          devices: state.devices,
          regionSlug: state.regionSlug,
          regionName: state.regionName,
          latitude: state.latitude,
          longitude: state.longitude,
          azimuth: state.azimuth,
          useOptimalTilt: state.useOptimalTilt,
          tilt: state.tilt,
          systemType: state.systemType,
          chemistry: state.chemistry,
          autonomyDays: state.autonomyDays,
          backupHours: state.backupHours,
          essentialLoadW: state.essentialLoadW,
          tariff: state.tariff,
          panelCountOverride: state.panelCountOverride,
        },
        calculation_result: result,
        equipment_selection: state.selection,
        roof_layout: state.roofLayout,
      };

      if (state.projectId) await api.updateProject(state.projectId, payload);
      else {
        const created = await api.createProject(payload);
        useCalculator.setState({ projectId: created.id });
      }
      setSaving('saved');
      setTimeout(() => setSaving('idle'), 2400);
    } catch (error) {
      setSaving('idle');
      setSaveError(error instanceof api.ApiError ? error.message : 'Не удалось сохранить проект.');
    }
  };

  return (
    <div className="flex flex-col gap-14">
      {/* ------------------------------------------------------------ главное */}
      <section className="grid-12 items-start gap-y-9">
        <div className="col-span-12 lg:col-span-6 xl:col-span-5">
          <StepIndex>06 · Результат</StepIndex>
          <h2 className="type-title md:mt-3 text-graphite-600">Рекомендуемая система</h2>

          <div className="mt-5 flex items-baseline gap-3">
            <Live
              value={hasArray ? array.power_kw : (backupHours ?? 0)}
              digits={hasArray ? 2 : 1}
              duration={900}
              className="type-figure text-green-700"
            />
            <span className="type-lede text-graphite-600">
              {hasArray ? 'кВт' : 'ч резерва'}
            </span>
          </div>

          {hasArray ? (
            <p className="type-body mt-6 max-w-[44ch] text-graphite-700">
              {array.panel_count} {panelsWord(array.panel_count)} по {array.panel_power_w} Вт на{' '}
              {num(array.area_m2, 1)} м² кровли. За год такая станция даёт{' '}
              {num(generation.annual_kwh)} кВт·ч — это {percent(generation.coverage_percent)} вашего
              годового расхода.
            </p>
          ) : (
            <p className="type-body mt-6 max-w-[44ch] text-graphite-700">
              {battery.module_count ? `${battery.module_count} АКБ` : 'Аккумуляторы'} на{' '}
              {num(battery.nominal_kwh, 1)} кВт·ч и инвертор{' '}
              {inverter.name ? `${inverter.name} на ` : ''}
              {num(inverter.power_kw, 1)} кВт. Когда
              отключат свет, приборы на {num(battery.essential_load_w ?? 0, 0)} Вт проработают
              около {num(backupHours ?? 0, 1)} ч, а заряжаются аккумуляторы от сети.
            </p>
          )}

          <div className="mt-6 flex flex-wrap gap-2">
            <Tag tone="green">{hasArray ? `${system.label} система` : system.label}</Tag>
            {result.location.name && <Tag>{result.location.name}</Tag>}
            {hasArray && (
              <Tag>
                {num(tilt.used_tilt, 0)}° · потери {percent(tilt.loss_percent, 1)}
              </Tag>
            )}
          </div>
        </div>

        {/* Спутники стоят рядом с главным числом, а не под всем блоком:
            крупная величина и её расшифровка должны читаться одним взглядом. */}
        <div className="col-span-12 lg:col-span-6 lg:col-start-7 lg:mt-16">
          {!hasArray ? (
            <dl className="grid grid-cols-2 gap-x-8 gap-y-7 border-t border-[var(--rule)] pt-7 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
              <Headline
                label="Аккумуляторов"
                value={
                  battery.module_count ? <Live value={battery.module_count} duration={700} /> : '—'
                }
                unit={battery.module_name ?? `${battery.system_voltage} В`}
              />
              <Headline
                label="Накопитель"
                value={<Live value={battery.nominal_kwh} digits={1} duration={900} />}
                unit="кВт·ч номинал"
              />
              <Headline
                label="Резерв"
                value={<Live value={backupHours ?? 0} digits={1} duration={900} />}
                unit={`ч при ${num(battery.essential_load_w ?? 0, 0)} Вт`}
                accent
              />
              <Headline
                label="Инвертор"
                value={<Live value={inverter.power_kw} digits={2} duration={900} />}
                unit="кВт"
              />
            </dl>
          ) : (
          <dl className="grid grid-cols-2 gap-x-8 gap-y-7 border-t border-[var(--rule)] pt-7 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
            <Headline
              label="Модулей"
              value={<Live value={array.panel_count} duration={700} />}
              unit={panelsWord(array.panel_count)}
            />
            <Headline
              label="Выработка"
              value={<Live value={generation.annual_kwh} duration={900} />}
              unit="кВт·ч в год"
            />
            <Headline
              label="Покрытие"
              value={
                <>
                  <Live value={generation.coverage_percent} duration={900} />%
                </>
              }
              unit="годового расхода"
              accent
            />
            <Headline
              label={battery.required ? 'Накопитель' : 'Инвертор'}
              value={
                <Live
                  value={battery.required ? battery.nominal_kwh : inverter.power_kw}
                  digits={battery.required ? 1 : 2}
                  duration={900}
                />
              }
              unit={battery.required ? 'кВт·ч номинал' : 'кВт'}
            />
          </dl>
          )}
        </div>
      </section>

      {result.warnings.length > 0 && (
        <section className="flex flex-col gap-2.5">
          {result.warnings.map((warning) => (
            <Note key={warning.text} level={warning.level}>
              {warning.text}
            </Note>
          ))}
        </section>
      )}

      {/* ---------------------------------------------------------- как вышло */}
      <section className="grid-12 gap-y-10">
        <div className={cn('col-span-12', hasArray ? 'lg:col-span-4' : 'lg:col-span-6')}>
          <h3 className="type-subtitle">
            {hasArray ? 'Как получилась эта мощность' : 'Как получился резерв'}
          </h3>
          <ol className="mt-5">
            {chain.map((link, index) => (
              <li
                key={link.key}
                className={cn(
                  'border-t py-4',
                  link.accent ? 'border-graphite-800' : 'border-[var(--rule)]',
                )}
              >
                <div className="flex items-baseline justify-between gap-4">
                  <span className="type-index text-graphite-500">{link.label}</span>
                  <span className="type-index text-graphite-300">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                </div>
                <div
                  className={cn(
                    'mt-2 flex items-baseline gap-2',
                    link.accent ? 'text-green-700' : 'text-graphite-900',
                  )}
                >
                  <span
                    className={cn(
                      'numeric leading-none font-medium',
                      link.accent ? 'text-[2rem]' : 'text-[1.375rem]',
                    )}
                  >
                    {link.value}
                  </span>
                  <span className="type-small text-graphite-500">{link.unit}</span>
                </div>
                <p className="type-small mt-1.5 text-graphite-500">{link.note}</p>
              </li>
            ))}
          </ol>
        </div>

        {hasArray && (
        <div className="col-span-12 lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
            <h3 className="type-subtitle">Энергия по месяцам</h3>
            <p className="type-small text-graphite-600">
              Худший месяц — {MONTHS_FULL[generation.worst_month - 1]}:{' '}
              {percent(generation.worst_month_coverage_percent)} расхода
            </p>
          </div>
          <div className="mt-5">
            <EnergyYear
              generation={generation.monthly_kwh}
              consumption={generation.monthly_consumption_kwh}
              worstMonth={generation.worst_month}
            />
          </div>
        </div>
        )}
      </section>

      {/* ---------------------------------------------------------- состав */}
      <section className="grid-12 gap-y-10">
        <div className="col-span-12 lg:col-span-6">
          <h3 className="type-subtitle">Состав системы</h3>
          <dl className="mt-4">
            {hasArray && (
              <Row
                term="Солнечные модули"
                value={`${array.panel_count} × ${array.panel_power_w} Вт`}
                note={`${num(array.power_kw, 2)} кВт · ${num(array.area_m2, 1)} м²`}
              />
            )}
            <Row
              term="Инвертор"
              value={`${num(inverter.power_kw, 2)} кВт`}
              note={
                hasArray
                  ? `пик ${num(inverter.peak_power_kw, 1)} кВт · пуск нагрузки ${num(consumption.surge_load_w / 1000, 1)} кВт`
                  : `пик ${num(inverter.peak_power_kw, 1)} кВт · заряжает аккумуляторы от сети`
              }
            />
            {battery.required ? (
              <>
                <Row
                  term="Накопитель"
                  value={`${num(battery.nominal_kwh, 1)} кВт·ч`}
                  note={`${num(battery.usable_kwh, 1)} кВт·ч полезной · ${num(battery.capacity_ah, 0)} А·ч при ${battery.system_voltage} В`}
                />
                {battery.module_count && battery.module_name && (
                  <Row
                    term="Батарейный блок"
                    value={`${battery.module_count} × ${battery.module_name}`}
                    note={`глубина разряда ${num(battery.dod * 100, 0)} %, ${reserveNote}`}
                  />
                )}
              </>
            ) : (
              <Row term="Накопитель" value="не требуется" note="сетевая система" />
            )}
            {hasArray && (
              <>
                <Row
                  term="Площадь под модули"
                  value={`${num(array.area_m2, 1)} м²`}
                  note={`со скатными проходами и отступами — около ${num(array.area_m2 * 1.2)} м²`}
                />
                <Row
                  term="Условия расчёта"
                  value={`PR ${num(system.performance_ratio, 2)}`}
                  note={
                    system.sizing_strategy === 'worst_month'
                      ? `по худшему месяцу (${MONTHS_FULL[(system.design_month ?? 12) - 1]})`
                      : 'по среднегодовому приходу'
                  }
                />
              </>
            )}
          </dl>
        </div>

        <div className="col-span-12 lg:col-span-6">
          <h3 className="type-subtitle">Деньги</h3>
          <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-6">
            <Headline
              label="Оборудование и монтаж"
              value={moneyShort(budget.total)}
              unit="под ключ"
            />
            {!hasArray && (
              <Headline
                label="Экономия"
                value="—"
                unit="заряд от сети: резерв, а не экономия"
              />
            )}
            {hasArray && (
            <>
            <Headline
              label="Экономия"
              value={moneyShort(economics.annual_savings_rub)}
              unit={`в год при ${num(economics.tariff_rub_kwh, 2)} ₽/кВт·ч`}
            />
            <Headline
              label="Окупаемость"
              value={economics.payback_years !== null ? num(economics.payback_years, 1) : '—'}
              unit={economics.payback_years !== null ? 'года при этом тарифе' : 'не окупается за срок службы'}
              accent={
                economics.payback_years !== null && economics.payback_years <= economics.lifetime_years
              }
            />
            <Headline
              label="Себестоимость энергии"
              value={economics.lcoe_rub_kwh !== null ? num(economics.lcoe_rub_kwh, 2) : '—'}
              unit="₽ за кВт·ч"
            />
            </>
            )}
          </dl>

          <dl className="mt-8">
            {budget.panels > 0 && <Row term="Солнечные панели" value={money(budget.panels)} />}
            <Row term="Инвертор" value={money(budget.inverter)} />
            {battery.required && <Row term="Аккумуляторы" value={money(budget.batteries)} />}
            {budget.mounting > 0 && <Row term="Крепления" value={money(budget.mounting)} />}
            <Row term="Кабель и защита" value={money(budget.wiring)} />
            <Row term="Монтаж" value={money(budget.installation)} />
            <Row term="Итого" value={money(budget.total)} accent />
          </dl>

          {hasArray && (
          <p className="type-small mt-4 text-graphite-500">
            Экономия считается только по той энергии, которая замещает покупку из сети —{' '}
            {num(economics.self_consumed_kwh)} кВт·ч в год. Излишек{' '}
            {num(economics.surplus_kwh)} кВт·ч денег не приносит: у частного лица сетевая
            компания его, как правило, не выкупает. За {economics.lifetime_years} лет с учётом
            деградации модулей — {moneyShort(economics.lifetime_savings_rub)}.
          </p>
          )}
        </div>
      </section>

      {/* --------------------------------------------------------- действия */}
      <section className="flex flex-wrap items-center gap-3 border-t border-[var(--rule)] pt-7 no-print">
        {hasArray && (
          <Button variant="quiet" size="md" onClick={() => state.goTo(STEP_ROOF)}>
            <Grid3x3 size={16} />
            {state.roofLayout ? 'Изменить раскладку' : 'Разложить на крыше'}
          </Button>
        )}
        <Button variant="quiet" size="md" onClick={handleSave} disabled={saving === 'saving'}>
          {saving === 'saved' ? <Check size={16} /> : <Save size={16} />}
          {saving === 'saved' ? 'Проект сохранён' : user ? 'Сохранить проект' : 'Войти и сохранить'}
        </Button>
        <Button variant="ghost" size="md" onClick={() => window.print()}>
          <Printer size={16} />
          Печать или PDF
        </Button>
        {saveError && <p className="type-small text-critical">{saveError}</p>}
      </section>
    </div>
  );
}

/* --------------------------------------------------------------- показатель */

function Headline({
  label,
  value,
  unit,
  accent,
}: {
  label: string;
  value: React.ReactNode;
  unit: string;
  accent?: boolean;
}) {
  return (
    <div>
      <dt className="type-index text-graphite-500">{label}</dt>
      <dd
        className={cn(
          'numeric mt-2 text-[1.625rem] leading-none font-medium',
          accent ? 'text-green-700' : 'text-graphite-900',
        )}
      >
        {value}
      </dd>
      <div className="type-small mt-1.5 text-graphite-500">{unit}</div>
    </div>
  );
}
