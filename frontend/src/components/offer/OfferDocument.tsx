'use client';

import { Row } from '@/components/calculator/parts';
import { Compatibility } from '@/components/equipment/Compatibility';
import { SystemDiagram } from '@/components/equipment/SystemDiagram';
import { RoofShowcase } from '@/components/roof/RoofShowcase';
import { energyBalance } from '@/lib/balance';
import { MONTHS_FULL, money, num, panelsWord, percent, piecesWord } from '@/lib/format';
import { reserveLabel } from '@/lib/reserve';
import { SHOP_NAME, SHOP_URL } from '@/lib/shop';
import type { CalculationResult, Configuration, RoofLayout } from '@/lib/types';

/**
 * Коммерческое предложение как документ.
 *
 * Один порядок: объект → визуализация → параметры → оборудование → стоимость →
 * выработка → следующий шаг. Свёрстан так, чтобы его можно было отправить
 * заказчику как есть: печать даёт готовый PDF, потому что вся служебная обвязка
 * живёт снаружи, а не внутри документа.
 *
 * Ничего не считает: все величины уже посчитаны сервером и утверждены
 * пользователем на предыдущих шагах.
 */

export function OfferDocument({
  configuration,
  result,
  roofLayout,
  place,
  date,
}: {
  configuration: Configuration;
  result: CalculationResult;
  roofLayout: RoofLayout | null;
  place: string;
  date: string;
}) {
  const { selection, metrics } = configuration;
  // Резервное питание: панелей нет, вместо выработки — часы резерва.
  const hasArray = metrics.panel_count > 0;
  const balance = energyBalance(
    metrics.monthly_generation_kwh,
    metrics.monthly_consumption_kwh,
  );

  const lines = [
    selection.panels && {
      key: 'panels',
      role: 'Солнечные модули',
      title: selection.panels.name,
      spec: `${selection.panels.power_w} Вт · КПД ${num(selection.panels.efficiency, 1)} %`,
      quantity: `${selection.panels.quantity} ${piecesWord(selection.panels.quantity)}`,
      unit: selection.panels.price,
      total: selection.panels.total_price,
      url: selection.panels.product_url,
    },
    selection.inverter && {
      key: 'inverter',
      role: 'Инвертор',
      title: selection.inverter.name,
      spec: `${num(selection.inverter.power_w / 1000, 1)} кВт · ${
        selection.inverter.battery_voltage ? `шина ${selection.inverter.battery_voltage} В` : 'без АКБ'
      }`,
      quantity: `${selection.inverter.quantity} ${piecesWord(selection.inverter.quantity)}`,
      unit: selection.inverter.price,
      total: selection.inverter.total_price,
      url: selection.inverter.product_url,
    },
    selection.batteries && {
      key: 'batteries',
      role: 'Аккумуляторы',
      title: selection.batteries.name,
      spec: `${selection.batteries.type} · ${selection.batteries.capacity_ah} А·ч · ${selection.batteries.voltage} В`,
      quantity: `${selection.batteries.quantity} ${piecesWord(selection.batteries.quantity)}`,
      unit: selection.batteries.price,
      total: selection.batteries.total_price,
      url: selection.batteries.product_url,
    },
  ].filter(Boolean) as Array<{
    key: string;
    role: string;
    title: string;
    spec: string;
    quantity: string;
    unit: number;
    total: number;
    url: string | null;
  }>;

  return (
    <article className="bg-paper-0 text-graphite-800">
      <div className="mx-auto flex max-w-[860px] flex-col gap-10 px-6 py-10 sm:px-10 sm:py-12">
        {/* ------------------------------------------------------------ шапка */}
        <header className="flex flex-wrap items-start justify-between gap-x-10 gap-y-5 border-b-2 border-graphite-800 pb-6">
          <div>
            <div className="type-index text-green-700">SolarCalc Pro</div>
            <h1 className="type-chapter mt-2 text-graphite-900">
              {hasArray ? 'Проект солнечной электростанции' : 'Проект резервного питания'}
            </h1>
            <p className="type-body mt-2 text-graphite-600">
              {hasArray
                ? `${metrics.system_label} система ${num(metrics.array_power_kw, 2)} кВт`
                : `${metrics.system_label}: резерв ${num(metrics.backup_hours ?? 0, 1)} ч`}
            </p>
          </div>
          <dl className="type-small min-w-[10rem] text-right">
            <div className="flex justify-between gap-6">
              <dt className="text-graphite-500">Объект</dt>
              <dd className="text-graphite-800">{place}</dd>
            </div>
            <div className="mt-1.5 flex justify-between gap-6">
              <dt className="text-graphite-500">Дата</dt>
              <dd className="numeric text-graphite-800">{date}</dd>
            </div>
            <div className="mt-1.5 flex justify-between gap-6">
              <dt className="text-graphite-500">Конфигурация</dt>
              <dd className="text-graphite-800">{configuration.title}</dd>
            </div>
            <div className="mt-1.5 flex justify-between gap-6">
              <dt className="text-graphite-500">Широта</dt>
              <dd className="numeric text-graphite-800">
                {num(result.location.latitude, 2)}°
              </dd>
            </div>
          </dl>
        </header>

        {/* ---------------------------------------------------- визуализация */}
        {hasArray && (
        <section>
          <h2 className="type-index text-graphite-500">Объект</h2>
          <RoofShowcase
            layout={roofLayout}
            panelCount={metrics.panel_count}
            panelWidthMm={selection.panels?.width_mm ?? 1134}
            panelHeightMm={selection.panels?.height_mm ?? 2278}
            className="mt-3 border border-[var(--rule)]"
          />
          <p className="type-small mt-2 text-graphite-500">
            {roofLayout?.image
              ? `Ваша крыша, ${metrics.panel_count} ${panelsWord(metrics.panel_count)} на ${num(metrics.area_m2, 1)} м²`
              : `Демонстрационный скат: ${metrics.panel_count} ${panelsWord(metrics.panel_count)} на ${num(metrics.area_m2, 1)} м²`}
          </p>
        </section>
        )}

        {/* ------------------------------------------------------- параметры */}
        <section>
          <h2 className="type-index text-graphite-500">Параметры системы</h2>
          <div className="mt-3 grid gap-x-10 gap-y-0 sm:grid-cols-2">
            <dl>
              {hasArray ? (
                <>
                  <Row term="Мощность массива" value={`${num(metrics.array_power_kw, 2)} кВт`} accent />
                  <Row
                    term="Солнечных модулей"
                    value={`${metrics.panel_count} × ${metrics.panel_power_w} Вт`}
                    note={`${num(metrics.area_m2, 1)} м² кровли`}
                  />
                  <Row
                    term="Уклон и ориентация"
                    value={`${num(result.tilt.used_tilt, 0)}° · ${num(result.tilt.azimuth, 0)}°`}
                    note={`потери ориентации ${percent(result.tilt.loss_percent, 1)}`}
                  />
                </>
              ) : (
                <>
                  <Row
                    term="Резерв при отключении"
                    value={`${num(metrics.backup_hours ?? 0, 1)} ч`}
                    note={`важные приборы ${num(result.battery.essential_load_w ?? 0, 0)} Вт`}
                    accent
                  />
                  <Row term="Заряд аккумуляторов" value="от сети" note="солнечных панелей нет" />
                </>
              )}
              {selection.inverter && (
                <Row
                  term="Инвертор"
                  value={`${num(selection.inverter.total_power_kw, 2)} кВт`}
                  note={selection.inverter.name}
                />
              )}
            </dl>
            <dl>
              {hasArray && (
                <>
                  <Row
                    term="Выработка за год"
                    value={`${num(metrics.annual_generation_kwh)} кВт·ч`}
                    note={`${num(metrics.annual_generation_kwh / Math.max(metrics.array_power_kw, 0.01))} кВт·ч с кВт`}
                  />
                  <Row
                    term="Покрытие расхода"
                    value={percent(balance.coveredPercent)}
                    note={`в ${MONTHS_FULL[metrics.worst_month - 1]}е — ${percent(metrics.worst_month_coverage_percent)}`}
                  />
                </>
              )}
              {selection.batteries ? (
                <Row
                  term="Накопитель"
                  value={`${num(selection.batteries.total_nominal_kwh, 1)} кВт·ч`}
                  note={`${selection.batteries.quantity} АКБ · ${reserveLabel(metrics)}`}
                />
              ) : (
                <Row term="Накопитель" value="не требуется" note="сетевая схема" />
              )}
              <Row
                term="Годовой расход объекта"
                value={`${num(balance.consumption)} кВт·ч`}
                note={`${num(result.consumption.daily_kwh, 1)} кВт·ч в сутки`}
              />
            </dl>
          </div>
        </section>

        {/* ----------------------------------------------------------- схема */}
        <section className="break-inside-avoid">
          <h2 className="type-index text-graphite-500">Схема подключения</h2>
          <div className="mt-3 border border-[var(--rule)] px-3 py-4 sm:px-5">
            <SystemDiagram configuration={configuration} />
          </div>
        </section>

        {/* --------------------------------------------------- спецификация */}
        <section className="break-inside-avoid">
          <h2 className="type-index text-graphite-500">Спецификация и стоимость</h2>
          <table className="mt-3 w-full">
            <thead>
              <tr className="border-b border-graphite-800">
                <th className="type-index py-2 text-left font-medium text-graphite-500">Позиция</th>
                <th className="type-index py-2 text-right font-medium text-graphite-500">Кол-во</th>
                <th className="type-index py-2 text-right font-medium text-graphite-500">Цена</th>
                <th className="type-index py-2 text-right font-medium text-graphite-500">Сумма</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key} className="border-b border-[var(--rule)]">
                  <td className="py-3 pr-4">
                    <div className="type-index text-graphite-500">{line.role}</div>
                    <div className="mt-1 text-[0.9375rem] text-graphite-900">{line.title}</div>
                    <div className="type-small mt-0.5 text-graphite-500">{line.spec}</div>
                    {line.url && (
                      <a
                        href={line.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="type-small text-green-700 underline-offset-4 hover:underline"
                      >
                        карточка товара
                      </a>
                    )}
                  </td>
                  <td className="numeric py-3 text-right text-[0.875rem] whitespace-nowrap text-graphite-700">
                    {line.quantity}
                  </td>
                  <td className="numeric py-3 text-right text-[0.875rem] whitespace-nowrap text-graphite-700">
                    {money(line.unit)}
                  </td>
                  <td className="numeric py-3 text-right text-[0.9375rem] whitespace-nowrap text-graphite-900">
                    {money(line.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-5 grid gap-x-10 sm:grid-cols-2">
            <dl>
              <Row term="Оборудование" value={money(selection.totals.equipment)} />
              {selection.totals.mounting > 0 && (
                <Row term="Крепления" value={money(selection.totals.mounting)} />
              )}
              <Row term="Кабель и защита" value={money(selection.totals.wiring)} />
              <Row term="Монтаж" value={money(selection.totals.installation)} />
            </dl>
            <dl>
              <Row term="Итого под ключ" value={money(selection.totals.total)} accent />
              {!hasArray && (
                <Row term="Экономия" value="—" note="резервное питание заряжается от сети" />
              )}
              {hasArray && (
              <>
              <Row
                term="Экономия за год"
                value={money(metrics.annual_savings_rub)}
                note={`при тарифе ${num(result.economics.tariff_rub_kwh, 2)} ₽/кВт·ч`}
              />
              <Row
                term="Окупаемость"
                value={
                  metrics.payback_years !== null
                    ? `${num(metrics.payback_years, 1)} года`
                    : 'дольше срока службы'
                }
              />
              <Row
                term="Себестоимость энергии"
                value={
                  result.economics.lcoe_rub_kwh !== null
                    ? `${num(result.economics.lcoe_rub_kwh, 2)} ₽/кВт·ч`
                    : '—'
                }
              />
              </>
              )}
            </dl>
          </div>
        </section>

        {/* -------------------------------------------------- совместимость */}
        <section className="break-inside-avoid">
          <Compatibility checks={configuration.compatibility} />
        </section>

        {/* -------------------------------------------------- следующий шаг */}
        <footer className="break-inside-avoid border-t-2 border-graphite-800 pt-6">
          <h2 className="type-subtitle">Следующий шаг</h2>
          <p className="type-body mt-2 max-w-[62ch] text-graphite-700">
            Предложение предварительное. Окончательная стоимость монтажа определяется после
            осмотра объекта: тип кровли, длина трассы и место установки инвертора влияют на
            крепления и кабель. Наличие позиций уточняется у магазина.
          </p>
          <p className="type-small mt-4 text-graphite-500">
            Оборудование и цены —{' '}
            <a
              href={SHOP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-green-700 underline-offset-4 hover:underline"
            >
              {SHOP_NAME}
            </a>
            , {date}. Расчёт выполнен SolarCalc Pro по инсоляции точки{' '}
            {num(result.location.latitude, 2)}°, {num(result.location.longitude, 2)}° (
            {result.location.insolation_source === 'model' ? 'климатическая модель' : 'NASA POWER'}).
          </p>
        </footer>
      </div>
    </article>
  );
}
