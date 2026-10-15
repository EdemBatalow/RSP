'use client';

import { ArrowUpRight } from 'lucide-react';

import { LineReveal, Rise, Stagger, StaggerItem } from '@/components/motion/Reveal';
import { ChapterHead } from '@/components/ui/Primitives';
import { EQUIPMENT, HYBRID } from '@/lib/example';
import { money, num } from '@/lib/format';

/**
 * Глава 05. Комплект из реального каталога.
 *
 * Позиции оформлены как строки каталога, а не как товарные карточки: крупное
 * название, техническая строка мелким моноширинным, цена справа. Вся строка —
 * ссылка на карточку товара в магазине.
 */

const ITEMS = [
  { key: 'panels', label: 'Солнечные панели', ...EQUIPMENT.panel },
  { key: 'inverter', label: 'Инвертор', ...EQUIPMENT.inverter },
  { key: 'batteries', label: 'Аккумуляторы', ...EQUIPMENT.battery },
];

export function ChapterEquipment() {
  const equipmentTotal = ITEMS.reduce((sum, item) => sum + item.price, 0);

  return (
    <section id="equipment" className="scroll-mt-24 py-20 md:py-28">
      <div className="shell">
        <div className="grid-12 gap-y-10">
          <div className="col-span-12 lg:col-span-5">
            <ChapterHead index="03" label="Оборудование">
              <LineReveal
                as="h2"
                className="type-headline mt-6 text-graphite-900"
                lines={['Не абстрактные', <>киловатты, а</>, <>артикулы с ценой</>]}
              />
            </ChapterHead>
          </div>

          <div className="col-span-12 lg:col-span-6 lg:col-start-7 lg:pt-16">
            <Rise delay={0.1}>
              <p className="type-lede measure text-graphite-600">
                Подбор идёт по каталогу магазина «Комфортный дом» в Симферополе: 22 модели
                панелей, 17 инверторов, 26 аккумуляторов. Любую позицию можно заменить вручную —
                комплект и смета пересчитаются.
              </p>
            </Rise>
          </div>
        </div>

        <div className="mt-14 md:mt-18">
          <Stagger as="ul" step={0.09} className="border-t border-graphite-800">
            {ITEMS.map((item) => (
              <StaggerItem as="li" key={item.key}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group grid grid-cols-1 items-baseline gap-x-8 gap-y-3 border-b border-[var(--rule)] py-7 transition-colors duration-300 hover:bg-paper-0 md:grid-cols-[160px_minmax(0,1fr)_auto] md:py-8"
                >
                  <span className="type-index text-graphite-400">{item.label}</span>

                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-[1.125rem] text-graphite-900 md:text-[1.375rem]">
                      <span
                        className="transition-colors duration-300 group-hover:text-green-700"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {item.name}
                      </span>
                      <ArrowUpRight
                        size={16}
                        className="shrink-0 -translate-x-1 text-graphite-300 opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:text-green-600 group-hover:opacity-100"
                      />
                    </span>
                    <span className="numeric mt-2 block text-[0.75rem] text-graphite-500">
                      {item.spec}
                    </span>
                  </span>

                  <span className="flex items-baseline gap-3 md:flex-col md:items-end md:gap-1">
                    <span className="numeric text-[1.0625rem] text-graphite-900">
                      {money(item.price)}
                    </span>
                    <span className="type-small text-graphite-400">{item.quantity} шт</span>
                  </span>
                </a>
              </StaggerItem>
            ))}
          </Stagger>

          <Rise delay={0.1}>
            <div className="grid grid-cols-1 items-baseline gap-x-8 gap-y-4 border-b border-graphite-800 py-8 md:grid-cols-[160px_minmax(0,1fr)_auto]">
              <span className="type-index text-graphite-400">Итого</span>
              <span className="type-small max-w-md text-graphite-500">
                Оборудование по каталогу. С креплениями, кабелем, защитой и монтажом комплект
                выходит {money(HYBRID.budgetTotal)}.
              </span>
              <span className="type-figure-sm text-graphite-900">{num(equipmentTotal)} ₽</span>
            </div>
          </Rise>
        </div>
      </div>
    </section>
  );
}
