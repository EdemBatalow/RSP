'use client';

import { useEffect, useState } from 'react';

import { Live, Row, StepIndex } from '@/components/calculator/parts';
import { ComponentCard } from '@/components/equipment/ComponentCard';
import type { Spec } from '@/components/equipment/ComponentCard';
import { Compatibility } from '@/components/equipment/Compatibility';
import { ConfigurationSwitch } from '@/components/equipment/ConfigurationSwitch';
import { ReplaceDialog } from '@/components/equipment/ReplaceDialog';
import { SystemDiagram } from '@/components/equipment/SystemDiagram';
import { Button } from '@/components/ui/Button';
import { Note, Spinner, Tag } from '@/components/ui/Primitives';
import { SHOP_NAME } from '@/lib/shop';
import { money, num, panelsWord, percent, piecesWord } from '@/lib/format';
import { reserveReason } from '@/lib/reserve';
import type { Configuration } from '@/lib/types';
import { useCalculator } from '@/store/calculator';
import type { ComponentKind } from '@/store/calculator';

/**
 * Шаг 07 — комплектация.
 *
 * Это не каталог. Порядок экрана — порядок вопросов, которые возникают у
 * человека: какая система предлагается → почему именно она → из чего собрана →
 * сходится ли она → сколько стоит → что дальше. Каталог открывается только
 * тогда, когда пользователь сам решил заменить позицию.
 */

export function StepEquipment() {
  const state = useCalculator();
  const [dialog, setDialog] = useState<ComponentKind | null>(null);

  const { result, configurations, configuring, loadConfigurations } = state;

  useEffect(() => {
    if (result && !configurations && !configuring) void loadConfigurations();
  }, [result, configurations, configuring, loadConfigurations]);

  const active = state.activeConfiguration();

  if (!result) {
    return (
      <Note level="warning">
        Комплект собирается под результат расчёта — вернитесь на шаг «Система» и рассчитайте
        станцию.
      </Note>
    );
  }

  if (!active) {
    return (
      <div className="flex flex-col items-start gap-5 py-20">
        <div className="flex items-center gap-3 text-graphite-500">
          <Spinner /> Собираем систему из каталога «{SHOP_NAME}»…
        </div>
        {state.error && !configuring && (
          <>
            <Note level="danger">{state.error}</Note>
            <Button variant="quiet" size="md" onClick={() => void loadConfigurations(true)}>
              Повторить подбор
            </Button>
          </>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-14">
        <Headline configuration={active} busy={configuring} />

        <ConfigurationSwitch
          configurations={configurations ?? []}
          activeKey={state.configKey}
          onChoose={state.chooseConfiguration}
          busy={configuring}
        />

        <Parts configuration={active} onReplace={setDialog} busy={configuring} />

        <Money configuration={active} />
      </div>

      {dialog && (
        <ReplaceDialog
          kind={dialog}
          currentId={currentId(active, dialog)}
          onClose={() => setDialog(null)}
          onPick={(id) => {
            setDialog(null);
            void state.replaceComponent(dialog, id);
          }}
        />
      )}
    </>
  );
}

/* ------------------------------------------------- 1. что предлагается и почему */

function Headline({ configuration, busy }: { configuration: Configuration; busy: boolean }) {
  const { metrics, selection } = configuration;

  return (
    <section className="grid-12 gap-y-10">
      <div className="col-span-12 lg:col-span-4">
        <StepIndex>07 · Оборудование</StepIndex>
        <h2 className="type-chapter md:mt-3 text-graphite-900">Ваша система</h2>

        <div className="mt-6 flex items-baseline gap-3">
          <Live
            value={metrics.panel_count > 0 ? metrics.array_power_kw : (metrics.backup_hours ?? 0)}
            digits={metrics.panel_count > 0 ? 2 : 1}
            duration={800}
            className="type-figure text-green-700"
          />
          <span className="type-lede text-graphite-600">
            {metrics.panel_count > 0 ? 'кВт' : 'ч резерва'}
          </span>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Tag tone="green">
            {metrics.panel_count > 0 ? `${metrics.system_label} система` : metrics.system_label}
          </Tag>
          {metrics.panel_count > 0 && (
            <Tag tone="cyan">
              {metrics.panel_count} {panelsWord(metrics.panel_count)}
            </Tag>
          )}
          {selection.batteries && (
            <Tag>{num(selection.batteries.total_nominal_kwh, 1)} кВт·ч накопителя</Tag>
          )}
        </div>

        <ul className="mt-7 border-t border-[var(--rule)] pt-5">
          {configuration.reasons.map((reason) => (
            <li
              key={reason}
              className="type-body border-b border-[var(--rule)] py-2.5 text-graphite-700 last:border-0"
            >
              {reason}
            </li>
          ))}
        </ul>

        <Compatibility checks={configuration.compatibility} className="mt-9" />
      </div>

      <div className="col-span-12 lg:col-span-8">
        <div className="border border-[var(--rule)] bg-paper-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-[var(--rule)] px-5 py-3.5">
            <span className="type-index text-graphite-500">Схема системы</span>
            <span className="type-small text-graphite-500">
              {busy ? 'пересобираем…' : configuration.summary}
            </span>
          </div>
          <div className="px-3 py-5 sm:px-6">
            <SystemDiagram configuration={configuration} />
          </div>
        </div>

        {configuration.warnings.length > 0 && (
          <div className="mt-5 flex flex-col gap-2.5">
            {configuration.warnings.map((warning) => (
              <Note key={warning.text} level={warning.level}>
                {warning.text}
              </Note>
            ))}
          </div>
        )}

        {selection.missing.length > 0 && (
          <Note level="warning" className="mt-5">
            В справочнике нет подходящих позиций:{' '}
            {selection.missing
              .map((item) =>
                item === 'panels' ? 'панели' : item === 'inverter' ? 'инвертор' : 'аккумуляторы',
              )
              .join(', ')}
            . Комплект неполный — уточните наличие у магазина.
          </Note>
        )}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------- 3. из чего собрана */

function Parts({
  configuration,
  onReplace,
  busy,
}: {
  configuration: Configuration;
  onReplace: (kind: ComponentKind) => void;
  busy: boolean;
}) {
  const { selection, metrics } = configuration;

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="type-index text-graphite-500">Состав комплекта</h3>
        <span className="type-small text-graphite-500">
          Позиции из каталога «{SHOP_NAME}» — любую можно заменить, система пересоберётся
        </span>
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
            headline={num(selection.panels.total_power_kw, 2)}
            headlineUnit="кВт массива"
            reason={`${selection.panels.quantity} × ${selection.panels.power_w} Вт закрывают расчётную потребность; поле займёт ${num(selection.panels.total_area_m2, 1)} м² кровли.`}
            specs={panelSpecs(selection)}
            totalPrice={selection.panels.total_price}
            unitPrice={selection.panels.price}
            productUrl={selection.panels.product_url}
            onReplace={() => onReplace('panels')}
            busy={busy}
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
            reason={inverterReason(configuration)}
            specs={inverterSpecs(selection)}
            totalPrice={selection.inverter.total_price}
            unitPrice={selection.inverter.price}
            productUrl={selection.inverter.product_url}
            onReplace={() => onReplace('inverter')}
            busy={busy}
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
            reason={`Глубина разряда ${percent(selection.batteries.dod * 100)} — до нагрузки доходит ${num(selection.batteries.energy_to_load_kwh, 1)} кВт·ч, этого хватает на ${reserveReason(metrics)}.`}
            specs={batterySpecs(selection)}
            totalPrice={selection.batteries.total_price}
            unitPrice={selection.batteries.price}
            productUrl={selection.batteries.product_url}
            onReplace={() => onReplace('batteries')}
            busy={busy}
          />
        ) : (
          <div className="flex flex-col justify-center border border-dashed border-[var(--rule-strong)] bg-paper-50 p-6">
            <div className="type-index text-graphite-500">Накопитель</div>
            <p className="type-body mt-3 text-graphite-600">
              В этой конфигурации аккумуляторов нет: излишек уходит в сеть, нехватку она же и
              покрывает. Свинцовый блок обычно стоит дороже всей остальной станции.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- 5. сколько стоит */

function Money({ configuration }: { configuration: Configuration }) {
  const { totals } = configuration.selection;
  const { metrics } = configuration;

  return (
    <section className="grid-12 gap-y-8">
      <div className="col-span-12 lg:col-span-5">
        <h3 className="type-index text-graphite-500">Стоимость комплекта</h3>
        <div className="mt-4 flex items-baseline gap-3">
          <Live
            value={totals.total}
            duration={800}
            className="type-figure-sm text-graphite-900"
          />
          <span className="type-small text-graphite-500">₽ под ключ</span>
        </div>
        <p className="type-small mt-4 max-w-[46ch] text-graphite-600">
          Цены — из каталога «{SHOP_NAME}» на дату расчёта. Крепления, кабель и монтаж оценены
          долей от стоимости оборудования и уточняются на объекте.
        </p>
      </div>

      <div className="col-span-12 lg:col-span-6 lg:col-start-7">
        <dl className="border-t border-[var(--rule)] pt-1">
          <Row term="Оборудование" value={money(totals.equipment)} />
          <Row term="Крепления" value={money(totals.mounting)} />
          <Row term="Кабель и защита" value={money(totals.wiring)} />
          <Row term="Монтаж" value={money(totals.installation)} />
          <Row term="Итого" value={money(totals.total)} accent />
          <Row
            term="Экономия за год"
            value={money(metrics.annual_savings_rub)}
            note={
              metrics.payback_years !== null
                ? `окупаемость ${num(metrics.payback_years, 1)} года`
                : 'не окупается за срок службы'
            }
          />
        </dl>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ мелочи */

function currentId(configuration: Configuration, kind: ComponentKind): number | null {
  const { selection } = configuration;
  if (kind === 'panels') return selection.panels?.id ?? null;
  if (kind === 'inverter') return selection.inverter?.id ?? null;
  return selection.batteries?.id ?? null;
}

function inverterReason(configuration: Configuration): string {
  const inverter = configuration.selection.inverter;
  if (!inverter) return '';
  const parts = [
    `Держит ${num(inverter.total_power_kw, 2)} кВт длительной нагрузки`,
    inverter.max_pv_power_w
      ? `принимает до ${num((inverter.max_pv_power_w * inverter.quantity) / 1000, 1)} кВт массива`
      : null,
    inverter.battery_voltage ? `работает на шине ${inverter.battery_voltage} В` : null,
  ].filter(Boolean);
  return `${parts.join(', ')}.`;
}

function panelSpecs(selection: Configuration['selection']): Spec[] {
  const panel = selection.panels;
  if (!panel) return [];
  return [
    { term: 'Мощность модуля', value: `${panel.power_w} Вт` },
    { term: 'КПД', value: `${num(panel.efficiency, 1)} %` },
    { term: 'Габариты', value: `${panel.width_mm} × ${panel.height_mm} мм` },
    { term: 'Площадь модуля', value: `${num(panel.area_m2, 2)} м²` },
    { term: 'Цена за ватт', value: `${num(panel.price_per_watt, 2)} ₽` },
    { term: 'Площадь массива', value: `${num(panel.total_area_m2, 1)} м²` },
  ];
}

function inverterSpecs(selection: Configuration['selection']): Spec[] {
  const inverter = selection.inverter;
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
    { term: 'Напряжение АКБ', value: inverter.battery_voltage ? `${inverter.battery_voltage} В` : '—' },
    { term: 'MPPT', value: inverter.mppt_count ? String(inverter.mppt_count) : '—' },
  ];
}

function batterySpecs(selection: Configuration['selection']): Spec[] {
  const battery = selection.batteries;
  if (!battery) return [];
  return [
    { term: 'Тип', value: battery.type },
    { term: 'Ёмкость модуля', value: `${battery.capacity_ah} А·ч · ${battery.voltage} В` },
    { term: 'Глубина разряда', value: percent(battery.dod * 100) },
    { term: 'Схема блока', value: `${battery.series} посл × ${battery.strings} парал` },
    { term: 'Номинал блока', value: `${num(battery.total_nominal_kwh, 1)} кВт·ч` },
    { term: 'Доходит до нагрузки', value: `${num(battery.energy_to_load_kwh, 1)} кВт·ч` },
  ];
}
