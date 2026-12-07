'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Check } from 'lucide-react';

import { Live, Row, StepIndex } from '@/components/calculator/parts';
import { ComponentCard } from '@/components/equipment/ComponentCard';
import type { Spec } from '@/components/equipment/ComponentCard';
import { OfferPreview } from '@/components/offer/OfferPreview';
import { EnergyBalance } from '@/components/project/EnergyBalance';
import { reserveLabel, reserveReason } from '@/lib/reserve';
import { energyBalance } from '@/lib/balance';
import { RoofShowcase } from '@/components/roof/RoofShowcase';
import { Button } from '@/components/ui/Button';
import { Note, Tag } from '@/components/ui/Primitives';
import * as api from '@/lib/api';
import { cn } from '@/lib/cn';
import { MONTHS_FULL, money, moneyShort, num, panelsWord, percent, piecesWord } from '@/lib/format';
import { SHOP_NAME } from '@/lib/shop';
import type { Configuration } from '@/lib/types';
import { useAuth } from '@/store/auth';
import {
  STEP_EQUIPMENT,
  STEP_LOAD,
  STEP_PLACE,
  STEP_ROOF,
  STEP_SUN,
  STEP_SYSTEM,
  useCalculator,
} from '@/store/calculator';

/**
 * Шаг 08 — готовый проект.
 *
 * Кульминация сценария: всё, что человек вводил и выбирал шесть экранов подряд,
 * собрано в один документ. Порядок повторяет порядок вопросов — вот проект на
 * вашей крыше → вот его мощность → вот откуда она взялась → что будет с
 * энергией в течение года → из чего система собрана → сколько стоит → почему
 * именно она → и один следующий шаг.
 *
 * Экран ничего не пересчитывает. Каждая величина приходит из ответа сервера,
 * который пользователь уже видел на своём шаге; здесь их только сводят вместе.
 */

const EnergyYear = dynamic(
  () => import('@/components/charts/EnergyYear').then((module) => module.EnergyYear),
  {
    ssr: false,
    loading: () => <div className="h-[356px] w-full animate-pulse bg-paper-200/60" />,
  },
);

export function StepProject({
  offerOpen,
  onOfferOpenChange,
}: {
  /** Предпросмотр открывается и с экрана, и из закреплённой полосы внизу. */
  offerOpen: boolean;
  onOfferOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const state = useCalculator();
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const configuration = state.activeConfiguration();
  const result = state.result;

  // Вступление проигрывается один раз за сеанс: возвращаясь на экран из
  // предпросмотра или с шага оборудования, человек хочет видеть проект, а не
  // ждать, пока он снова соберётся.
  const introSeen = state.projectIntroSeen;
  useEffect(() => {
    if (!introSeen) state.markProjectIntroSeen();
    // Отметка ставится один раз при первом показе экрана.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!configuration || !result) {
    return (
      <Note level="warning">
        Проект собирается из выбранной комплектации — вернитесь на шаг «Оборудование».
      </Note>
    );
  }

  const { selection, metrics } = configuration;
  const place =
    result.location.name ??
    `${num(result.location.latitude, 2)}°, ${num(result.location.longitude, 2)}°`;
  const date = new Date()
    .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    .replace(/\s*г\.$/, '');

  const handleSave = async () => {
    if (!user) {
      router.push('/login?next=/calculator');
      return;
    }
    setSaving('saving');
    setSaveError(null);
    try {
      const payload = {
        title: `${place} — ${num(metrics.array_power_kw, 2)} кВт`,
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
          panelId: state.panelId,
          inverterId: state.inverterId,
          batteryId: state.batteryId,
          configKey: state.configKey,
        },
        calculation_result: result,
        equipment_selection: selection,
        roof_layout: state.roofLayout,
      };

      if (state.projectId) await api.updateProject(state.projectId, payload);
      else {
        const created = await api.createProject(payload);
        useCalculator.setState({ projectId: created.id });
      }
      setSaving('saved');
    } catch (error) {
      setSaving('idle');
      setSaveError(error instanceof api.ApiError ? error.message : 'Не удалось сохранить проект.');
    }
  };

  return (
    <>
      <div className="flex flex-col gap-16 md:gap-20">
        <Hero
          configuration={configuration}
          layout={state.roofLayout}
          place={place}
          animate={!introSeen}
        />

        <Path />

        {configuration.metrics.panel_count > 0 && (
          <>
            <Year configuration={configuration} />
            <EnergyBalance configuration={configuration} />
          </>
        )}

        <Kit configuration={configuration} />

        <Cost configuration={configuration} tariff={result.economics.tariff_rub_kwh} />

        <Final
          configuration={configuration}
          onOffer={() => onOfferOpenChange(true)}
          saveError={saveError}
        />
      </div>

      {offerOpen && (
        <OfferPreview
          configuration={configuration}
          result={result}
          roofLayout={state.roofLayout}
          place={place}
          date={date}
          authorized={Boolean(user)}
          saving={saving}
          onSave={() => void handleSave()}
          onClose={() => onOfferOpenChange(false)}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------- 1. проект */

function Hero({
  configuration,
  layout,
  place,
  animate,
}: {
  configuration: Configuration;
  layout: ReturnType<typeof useCalculator.getState>['roofLayout'];
  place: string;
  animate: boolean;
}) {
  const { metrics, selection } = configuration;
  // Резервное питание: панелей нет, главная величина — часы резерва.
  const hasArray = metrics.panel_count > 0;
  const hours = metrics.backup_hours ?? 0;
  // Та же величина, что в блоке баланса ниже: две разные цифры под одинаковой
  // подписью «покрытие» на одном экране читаются как ошибка расчёта.
  const balance = energyBalance(
    metrics.monthly_generation_kwh,
    metrics.monthly_consumption_kwh,
  );

  return (
    <section>
      <div className="grid-12 items-end gap-y-6">
        <div className="col-span-12 lg:col-span-7">
          <StepIndex>08 · Проект</StepIndex>
          {/* Названия населённых пунктов в справочнике лежат в именительном
              падеже и не склоняются, поэтому место стоит отдельной строкой, а
              не внутри фразы: «для дома в Симферополь» читается как ошибка. */}
          <h2 className="type-headline text-graphite-900 md:mt-3">
            {hasArray ? 'Солнечная станция для вашего дома' : 'Резервное питание для вашего дома'}
          </h2>
          <p className="type-index mt-4 text-graphite-500">
            {place} ·{' '}
            {hasArray
              ? `${num(configuration.metrics.array_power_kw, 2)} кВт`
              : `резерв ${num(hours, 1)} ч`}
          </p>
        </div>
        <div className="col-span-12 lg:col-span-4 lg:col-start-9">
          <p className="type-body max-w-[42ch] text-graphite-600">
            {hasArray
              ? `${metrics.system_label} система на ${metrics.panel_count} ${panelsWord(metrics.panel_count)}.`
              : `Инвертор и ${metrics.module_count ?? ''} АКБ: при отключении сети важные приборы работают около ${num(hours, 1)} ч, заряжаются аккумуляторы от сети.`}{' '}
            Всё, что вы указали на предыдущих шагах, сведено здесь — от расхода до конкретных
            моделей из каталога.
          </p>
        </div>
      </div>

      {/* Изображение работает во всю ширину рабочей области: это главный
          результат, и обрамлять его карточкой значит его же уменьшить. */}
      {hasArray && (
      <figure className="relative mt-8">
        <RoofShowcase
          layout={layout}
          panelCount={metrics.panel_count}
          panelWidthMm={selection.panels?.width_mm ?? 1134}
          panelHeightMm={selection.panels?.height_mm ?? 2278}
          animate={animate}
          aspect="auto"
          className="aspect-4/3 sm:aspect-16/9 lg:aspect-[12/5]"
        />

        {/* Накладка одна и в углу: снимок не должен превращаться в приборную
            панель — он и есть результат. На узком экране её нет вовсе: три
            величины занимали бы половину кадра, а те же цифры стоят строкой
            ниже, крупнее и без наложения на изображение. */}
        <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-4 p-4 sm:p-6">
          <dl className="hidden flex-wrap gap-x-8 gap-y-3 rounded-[var(--radius-sm)] bg-graphite-900/78 px-4 py-3 backdrop-blur-[2px] sm:flex sm:px-5 sm:py-4">
            <Overlay label="Мощность" value={num(metrics.array_power_kw, 2)} unit="кВт" lead />
            <Overlay
              label="Модулей"
              value={String(metrics.panel_count)}
              unit={panelsWord(metrics.panel_count)}
            />
            <Overlay
              label="Выработка"
              value={num(metrics.annual_generation_kwh)}
              unit="кВт·ч в год"
            />
          </dl>
          {!layout?.image && (
            <span className="type-index rounded-[var(--radius-sm)] bg-graphite-900/78 px-3 py-2 text-paper-200">
              демонстрационный скат
            </span>
          )}
        </figcaption>
      </figure>
      )}

      {/* ---------------------------------------------- 2. основной результат */}
      <div className="grid-12 mt-12 items-start gap-y-10">
        <div className="col-span-12 lg:col-span-5">
          <div className="type-index text-graphite-500">Ваша система</div>
          <div className="mt-4 flex items-baseline gap-3">
            <Live
              value={hasArray ? metrics.array_power_kw : hours}
              digits={hasArray ? 2 : 1}
              duration={1100}
              className="type-figure text-green-700"
            />
            <span className="type-lede text-graphite-600">{hasArray ? 'кВт' : 'ч резерва'}</span>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Tag tone="green">{metrics.system_label}</Tag>
            <Tag tone="cyan">{configuration.title}</Tag>
            {selection.batteries && <Tag>{reserveLabel(metrics)}</Tag>}
          </div>
        </div>

        <dl className="col-span-12 grid grid-cols-2 gap-x-8 gap-y-8 border-t border-[var(--rule)] pt-8 sm:grid-cols-3 lg:col-span-6 lg:col-start-7">
          {hasArray ? (
            <>
              <Metric
                label="Модулей"
                value={String(metrics.panel_count)}
                unit={`× ${metrics.panel_power_w} Вт`}
              />
              <Metric
                label="Площадь массива"
                value={num(metrics.area_m2, 1)}
                unit="м² кровли"
              />
              <Metric
                label="Выработка"
                value={num(metrics.annual_generation_kwh)}
                unit="кВт·ч в год"
              />
              <Metric
                label="Покрытие расхода"
                value={num(balance.coveredPercent, 0)}
                unit="% закрывает солнце"
                accent
              />
            </>
          ) : (
            <>
              <Metric
                label="Резерв"
                value={num(hours, 1)}
                unit="ч при отключении сети"
                accent
              />
              <Metric
                label="Аккумуляторов"
                value={String(selection.batteries?.quantity ?? metrics.module_count ?? 0)}
                unit={selection.batteries ? `по ${selection.batteries.capacity_ah} А·ч` : 'шт'}
              />
            </>
          )}
          <Metric
            label="Инвертор"
            value={num(selection.inverter?.total_power_kw ?? metrics.inverter_power_kw, 2)}
            unit="кВт"
          />
          <Metric
            label="Накопитель"
            value={
              selection.batteries ? num(selection.batteries.total_nominal_kwh, 1) : '—'
            }
            unit={selection.batteries ? 'кВт·ч' : 'не требуется'}
          />
        </dl>
      </div>
    </section>
  );
}

function Overlay({
  label,
  value,
  unit,
  lead,
}: {
  label: string;
  value: string;
  unit: string;
  lead?: boolean;
}) {
  return (
    <div>
      <dt className="type-index text-paper-400">{label}</dt>
      <dd
        className={cn(
          'numeric mt-1 flex items-baseline gap-1.5 text-paper-0',
          lead ? 'text-[1.5rem] leading-none font-medium' : 'text-[1.125rem] leading-none',
        )}
      >
        {value}
        <span className="type-small text-paper-300">{unit}</span>
      </dd>
    </div>
  );
}

function Metric({
  label,
  value,
  unit,
  accent,
}: {
  label: string;
  value: string;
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

/* --------------------------------------------------- 3. как собран этот проект */

/**
 * Путь проекта: шесть введённых величин в том порядке, в каком их спрашивали.
 * Это и есть визуальная история — и одновременно навигация: любое звено
 * возвращает на свой шаг, а не в начало сценария.
 */
function Path() {
  const state = useCalculator();
  const profile = state.profile();
  const result = state.result;
  const layout = state.roofLayout;
  if (!result) return null;

  const steps: Array<{ step: number; label: string; value: string; note: string }> = [
    {
      step: STEP_LOAD,
      label: 'Дом',
      value: `${num(profile.averageMonthlyKwh)} кВт·ч`,
      note: 'в среднем за месяц',
    },
    {
      step: STEP_PLACE,
      label: 'Место',
      value: state.regionName ?? `${num(result.location.latitude, 2)}°`,
      note: `${num(result.location.annual_ghi)} кВт·ч/м² в год`,
    },
    {
      step: STEP_SUN,
      label: 'Скат',
      value: `${num(result.tilt.used_tilt, 0)}°`,
      note: `потери ${percent(result.tilt.loss_percent, 1)}`,
    },
    {
      step: STEP_ROOF,
      label: 'Крыша',
      value: layout
        ? `${layout.panelCount} из ${layout.capacity ?? layout.panelCount}`
        : 'без раскладки',
      note: layout ? 'посадочных мест занято' : 'проверить размещение',
    },
    {
      step: STEP_SYSTEM,
      label: 'Схема',
      value: result.system.label,
      note: result.battery.required
        ? reserveReason({
            battery_sizing: result.battery.sizing,
            backup_hours: result.battery.backup_hours_actual,
            autonomy_days: result.battery.autonomy_days,
          })
        : 'без накопителя',
    },
    {
      step: STEP_EQUIPMENT,
      label: 'Комплект',
      value: moneyShort(result.budget.total),
      note: 'оборудование и монтаж',
    },
  ];

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="type-index text-graphite-500">Как собран этот проект</h3>
        <span className="type-small text-graphite-500">
          Любое звено открывается для правки — расчёт не начинается заново
        </span>
      </div>

      <ol className="mt-4 grid grid-cols-2 gap-px border border-[var(--rule)] bg-[var(--rule)] sm:grid-cols-3 lg:grid-cols-6">
        {steps
          .filter(
            (item) =>
              result.array.panel_count > 0 || (item.step !== STEP_SUN && item.step !== STEP_ROOF),
          )
          .map((item, index) => (
          <li key={item.step} className="bg-paper-0">
            <button
              type="button"
              onClick={() => {
                state.goTo(item.step);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="group flex h-full w-full flex-col items-start gap-1 p-4 text-left transition-colors hover:bg-paper-100"
            >
              <span className="type-index flex w-full items-center justify-between text-graphite-400">
                {String(index + 1).padStart(2, '0')}
                <ArrowUpRight
                  size={13}
                  className="opacity-0 transition-opacity group-hover:opacity-100"
                />
              </span>
              <span className="type-index text-graphite-500">{item.label}</span>
              <span className="numeric mt-1 text-[1.0625rem] leading-tight text-graphite-900">
                {item.value}
              </span>
              <span className="type-small text-graphite-500">{item.note}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------- 4. год целиком */

function Year({ configuration }: { configuration: Configuration }) {
  const { metrics } = configuration;

  return (
    <section className="grid-12 gap-y-8">
      <div className="col-span-12 lg:col-span-3">
        <h3 className="type-index text-graphite-500">Год целиком</h3>
        <p className="type-body mt-4 max-w-[36ch] text-graphite-600">
          Летом станция отдаёт больше, чем дом успевает потребить, зимой — меньше. Наведите на
          месяц, чтобы увидеть точные значения.
        </p>
        <p className="type-small mt-5 border-t border-[var(--rule)] pt-4 text-graphite-500">
          Худший месяц — {MONTHS_FULL[metrics.worst_month - 1]}:{' '}
          {percent(metrics.worst_month_coverage_percent)} расхода.
        </p>
      </div>

      <div className="col-span-12 lg:col-span-9">
        <EnergyYear
          generation={metrics.monthly_generation_kwh}
          consumption={metrics.monthly_consumption_kwh}
          worstMonth={metrics.worst_month}
          height={300}
        />
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- 6. комплект */

function Kit({ configuration }: { configuration: Configuration }) {
  const { selection } = configuration;
  const goTo = useCalculator((state) => state.goTo);
  const open = () => {
    goTo(STEP_EQUIPMENT);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="type-index text-graphite-500">Оборудование</h3>
        <span className="type-small text-graphite-500">Из каталога «{SHOP_NAME}»</span>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {selection.panels && (
          <ComponentCard
            kind="panels"
            role="Солнечные модули"
            name={selection.panels.name}
            manufacturer={selection.panels.manufacturer}
            imageUrl={selection.panels.image_url}
            quantity={selection.panels.quantity}
            quantityUnit={piecesWord(selection.panels.quantity)}
            headline={String(selection.panels.quantity)}
            headlineUnit={`× ${selection.panels.power_w} Вт`}
            reason={`${num(selection.panels.total_power_kw, 2)} кВт массива на ${num(selection.panels.total_area_m2, 1)} м² кровли.`}
            specs={panelSpecs(configuration)}
            totalPrice={selection.panels.total_price}
            unitPrice={selection.panels.price}
            productUrl={selection.panels.product_url}
            onReplace={open}
          />
        )}
        {selection.inverter && (
          <ComponentCard
            kind="inverter"
            role="Инвертор"
            name={selection.inverter.name}
            manufacturer={selection.inverter.manufacturer}
            imageUrl={selection.inverter.image_url}
            quantity={selection.inverter.quantity}
            quantityUnit={piecesWord(selection.inverter.quantity)}
            headline={num(selection.inverter.total_power_kw, 2)}
            headlineUnit="кВт длительной"
            reason={
              !selection.panels && selection.inverter.battery_voltage
                ? `Шина ${selection.inverter.battery_voltage} В — заряжает аккумуляторы от сети и за доли секунды переключает дом на них.`
                : selection.inverter.battery_voltage
                  ? `Гибридный, шина ${selection.inverter.battery_voltage} В — держит и массив, и накопитель.`
                  : 'Принимает массив и отдаёт переменный ток в сеть дома.'
            }
            specs={inverterSpecs(configuration)}
            totalPrice={selection.inverter.total_price}
            unitPrice={selection.inverter.price}
            productUrl={selection.inverter.product_url}
            onReplace={open}
          />
        )}
        {selection.batteries ? (
          <ComponentCard
            kind="batteries"
            role="Накопитель"
            name={selection.batteries.name}
            manufacturer={selection.batteries.manufacturer}
            imageUrl={selection.batteries.image_url}
            quantity={selection.batteries.quantity}
            quantityUnit={piecesWord(selection.batteries.quantity)}
            headline={num(selection.batteries.total_nominal_kwh, 1)}
            headlineUnit="кВт·ч номинала"
            reason={`${num(selection.batteries.energy_to_load_kwh, 1)} кВт·ч доходит до нагрузки — ${reserveReason(configuration.metrics)}.`}
            specs={batterySpecs(configuration)}
            totalPrice={selection.batteries.total_price}
            unitPrice={selection.batteries.price}
            productUrl={selection.batteries.product_url}
            onReplace={open}
          />
        ) : (
          <div className="flex flex-col justify-center border border-dashed border-[var(--rule-strong)] bg-paper-50 p-6">
            <div className="type-index text-graphite-500">Накопитель</div>
            <p className="type-body mt-3 text-graphite-600">
              В этой конфигурации его нет: излишек уходит в сеть, нехватку она же и покрывает.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/* --------------------------------------------------- 7–8. стоимость и экономика */

function Cost({ configuration, tariff }: { configuration: Configuration; tariff: number }) {
  const { selection, metrics } = configuration;
  const { totals } = selection;

  return (
    <section className="grid-12 gap-y-10">
      <div className="col-span-12 lg:col-span-5">
        <h3 className="type-index text-graphite-500">Стоимость</h3>
        <div className="mt-4 flex items-baseline gap-3">
          <Live value={totals.total} duration={1100} className="type-figure-sm text-graphite-900" />
          <span className="type-small text-graphite-500">₽ под ключ</span>
        </div>
        <dl className="mt-7">
          <Row term="Оборудование" value={money(totals.equipment)} />
          {totals.mounting > 0 && <Row term="Крепления" value={money(totals.mounting)} />}
          <Row term="Кабель и защита" value={money(totals.wiring)} />
          <Row term="Монтаж" value={money(totals.installation)} />
          <Row term="Итого" value={money(totals.total)} accent />
        </dl>
      </div>

      {metrics.panel_count === 0 ? (
        <div className="col-span-12 lg:col-span-6 lg:col-start-7">
          <h3 className="type-index text-graphite-500">Экономика</h3>
          <p className="type-body mt-4 max-w-[46ch] text-graphite-600">
            Резервное питание не экономит на счёте: аккумуляторы заряжаются от сети. Его ценность —
            свет, холодильник и связь во время отключений. Цены — из каталога «{SHOP_NAME}» на
            дату расчёта, монтаж уточняется на объекте.
          </p>
        </div>
      ) : (
      <div className="col-span-12 lg:col-span-6 lg:col-start-7">
        <h3 className="type-index text-graphite-500">Экономика</h3>
        <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-7">
          <Metric
            label="Экономия"
            value={moneyShort(metrics.annual_savings_rub)}
            unit={`в год при ${num(tariff, 2)} ₽/кВт·ч`}
            accent
          />
          <Metric
            label="Окупаемость"
            value={metrics.payback_years !== null ? num(metrics.payback_years, 1) : '—'}
            unit={metrics.payback_years !== null ? 'года' : 'дольше срока службы'}
          />
        </dl>
        <p className="type-small mt-7 max-w-[52ch] border-t border-[var(--rule)] pt-4 text-graphite-500">
          Экономия считается только по энергии, которая замещает покупку из сети. Излишек денег
          не приносит: у частного лица сетевая компания его, как правило, не выкупает. Цены —
          из каталога «{SHOP_NAME}» на дату расчёта, монтаж уточняется на объекте.
        </p>
      </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------ 9, 14. почему и что дальше */

function Final({
  configuration,
  onOffer,
  saveError,
}: {
  configuration: Configuration;
  onOffer: () => void;
  saveError: string | null;
}) {
  const goTo = useCalculator((state) => state.goTo);

  return (
    <section className="grid-12 gap-y-10 border-t border-graphite-800 pt-10">
      <div className="col-span-12 lg:col-span-5">
        <h3 className="type-subtitle">Почему мы рекомендуем эту конфигурацию</h3>
        <ul className="mt-5">
          {configuration.reasons.map((reason) => (
            <li
              key={reason}
              className="flex items-baseline gap-3 border-b border-[var(--rule)] py-3 last:border-0"
            >
              <Check size={13} className="relative top-0.5 shrink-0 text-green-600" />
              <span className="type-body text-graphite-700">{reason}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="col-span-12 lg:col-span-6 lg:col-start-7">
        <h3 className="type-subtitle">Что дальше</h3>
        <p className="type-body mt-4 max-w-[46ch] text-graphite-600">
          Предложение можно посмотреть целиком, сохранить в PDF и отдать монтажнику. Проект
          останется в личном кабинете — к нему можно вернуться и пересчитать.
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Button size="lg" onClick={onOffer}>
            Получить коммерческое предложение
          </Button>
          <Button
            variant="ghost"
            size="lg"
            onClick={() => {
              goTo(STEP_EQUIPMENT);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            Изменить конфигурацию
          </Button>
        </div>

        {saveError && <p className="type-small mt-4 text-critical">{saveError}</p>}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- спецификации */

function panelSpecs(configuration: Configuration): Spec[] {
  const panel = configuration.selection.panels;
  if (!panel) return [];
  return [
    { term: 'Мощность модуля', value: `${panel.power_w} Вт` },
    { term: 'КПД', value: `${num(panel.efficiency, 1)} %` },
    { term: 'Габариты', value: `${panel.width_mm} × ${panel.height_mm} мм` },
    { term: 'Площадь массива', value: `${num(panel.total_area_m2, 1)} м²` },
    { term: 'Цена за ватт', value: `${num(panel.price_per_watt, 2)} ₽` },
  ];
}

function inverterSpecs(configuration: Configuration): Spec[] {
  const inverter = configuration.selection.inverter;
  if (!inverter) return [];
  return [
    { term: 'Тип', value: inverter.type === 'hybrid' ? 'гибридный' : inverter.type },
    { term: 'Длительная мощность', value: `${num(inverter.power_w / 1000, 1)} кВт` },
    {
      term: 'Пиковая мощность',
      value: inverter.peak_power_w ? `${num(inverter.peak_power_w / 1000, 1)} кВт` : '—',
    },
    {
      term: 'Вход PV',
      value: inverter.max_pv_power_w ? `до ${num(inverter.max_pv_power_w / 1000, 1)} кВт` : '—',
    },
    {
      term: 'Напряжение АКБ',
      value: inverter.battery_voltage ? `${inverter.battery_voltage} В` : '—',
    },
  ];
}

function batterySpecs(configuration: Configuration): Spec[] {
  const battery = configuration.selection.batteries;
  if (!battery) return [];
  return [
    { term: 'Тип', value: battery.type },
    { term: 'Ёмкость модуля', value: `${battery.capacity_ah} А·ч · ${battery.voltage} В` },
    { term: 'Глубина разряда', value: percent(battery.dod * 100) },
    { term: 'Схема блока', value: `${battery.series} посл × ${battery.strings} парал` },
    { term: 'Доходит до нагрузки', value: `${num(battery.energy_to_load_kwh, 1)} кВт·ч` },
  ];
}
