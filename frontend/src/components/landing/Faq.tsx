'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';

import { LineReveal, Rise, timing } from '@/components/motion/Reveal';
import { ChapterHead } from '@/components/ui/Primitives';
import { cn } from '@/lib/cn';

const ITEMS = [
  {
    question: 'Насколько точен расчёт',
    answer:
      'Суточное потребление, ёмкость АКБ с учётом глубины разряда и КПД, мощность массива через инсоляцию и Performance Ratio, потери от угла и азимута — всё считается по инженерным формулам. Годовой приход на наклонную плоскость сходится с эталоном PVGIS в пределах 4 %, причём в консервативную сторону. Итоговая погрешность по выработке обычно 8–12 %: реальная облачность, затенение и загрязнение панелей отличаются год от года. Для проекта и сметы этого достаточно, для банковского бизнес-плана нужны замеры на месте.',
  },
  {
    question: 'Откуда берутся данные по солнцу',
    answer:
      'Помесячный приход считается по широте объекта и климатическому индексу ясности региона. Сами индексы получены обратным пересчётом из многолетних данных PVGIS для опорного города каждой из девяти климатических зон — от Сочи до Владивостока. Если доступен интернет, значения дополнительно уточняются через NASA POWER и сохраняются в кэше.',
  },
  {
    question: 'Почему автономной станции нужно вдвое больше панелей',
    answer:
      'Две причины. Энергия проходит через аккумуляторы и инвертор, Performance Ratio падает с 0,78 до 0,62. Но важнее другое: автономная станция считается по худшему месяцу, а не по среднегодовому приходу — иначе в декабре она просто встанет. Гибридная считается по среднему за год, потому что дефицит закрывает сеть.',
  },
  {
    question: 'Что такое глубина разряда и почему она так важна',
    answer:
      'Глубина разряда — доля ёмкости, которую можно использовать без ускоренной деградации. У свинцово-кислотных AGM и GEL это 50–55 %, у литиевых LiFePO4 — 85 %. Чтобы получить 10 кВт·ч полезной энергии, нужно поставить около 25 кВт·ч AGM или 13 кВт·ч литиевых. Мы всегда показываем и номинальную, и полезную ёмкость, а подбор считает блок именно от полезной энергии.',
  },
  {
    question: 'Нужно ли фото крыши',
    answer:
      'Расчёт станции работает и без него. Фото нужно, чтобы проверить, поместится ли нужное количество панелей на конкретный скат, и получить схему раскладки. Часто именно на этом шаге выясняется, что крыша ограничивает мощность сильнее, чем бюджет.',
  },
  {
    question: 'Это интернет-магазин',
    answer:
      'Нет. SolarCalc Pro — расчётный сервис. Оборудование в подборе — реальные позиции каталога комфортныйдом82.рф с ценами и ссылками; покупка происходит на стороне магазина.',
  },
];

export function Faq() {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq" className="scroll-mt-24 pb-20 md:pb-28">
      <div className="shell">
        <div className="grid-12 gap-y-10">
          <div className="col-span-12 lg:col-span-4">
            <div className="lg:sticky lg:top-28">
              <ChapterHead index="04" label="Вопросы">
                <LineReveal
                  as="h2"
                  className="type-chapter mt-6 text-graphite-900"
                  lines={['Что обычно', <>спрашивают</>]}
                />
              </ChapterHead>
              <Rise delay={0.15}>
                <p className="type-small mt-6 max-w-xs leading-relaxed text-graphite-500">
                  Не нашли ответ — позвоните в «Комфортный дом»:{' '}
                  <a
                    href="tel:+79782470070"
                    className="text-green-700 underline decoration-green-300 underline-offset-4 transition-colors hover:decoration-green-600"
                  >
                    +7 (978) 24-700-70
                  </a>
                </p>
              </Rise>
            </div>
          </div>

          <div className="col-span-12 lg:col-span-7 lg:col-start-6">
            <ul className="border-t border-graphite-800">
              {ITEMS.map((item, index) => {
                const isOpen = open === index;
                return (
                  <li key={item.question} className="border-b border-[var(--rule)]">
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : index)}
                      aria-expanded={isOpen}
                      className="group flex w-full items-start gap-6 py-6 text-left"
                    >
                      <span className="type-index mt-2 shrink-0 text-graphite-300">
                        {String(index + 1).padStart(2, '0')}
                      </span>

                      <span
                        className={cn(
                          'flex-1 text-[1.0625rem] leading-snug transition-colors duration-300 md:text-[1.25rem]',
                          isOpen ? 'text-green-800' : 'text-graphite-900 group-hover:text-green-800',
                        )}
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {item.question}
                      </span>

                      {/* Плюс превращается в минус поворотом — без смены иконки. */}
                      <span className="relative mt-2.5 h-3 w-3 shrink-0" aria-hidden>
                        <span className="absolute top-1/2 left-0 h-px w-3 -translate-y-1/2 bg-graphite-500" />
                        <span
                          className={cn(
                            'absolute top-0 left-1/2 h-3 w-px -translate-x-1/2 bg-graphite-500 transition-transform duration-400 ease-[var(--ease-reveal)]',
                            isOpen ? 'rotate-90 opacity-0' : 'rotate-0',
                          )}
                        />
                      </span>
                    </button>

                    {/* Ответ смонтирован всегда: анимация только на animate, без exit-фазы,
                        поэтому раскрытие не зависит от завершения обратного перехода. */}
                    <motion.div
                      initial={false}
                      animate={{ height: isOpen ? 'auto' : 0, opacity: isOpen ? 1 : 0 }}
                      transition={timing(reduced, 0.42)}
                      className="overflow-hidden"
                      aria-hidden={!isOpen}
                    >
                      <p className="type-body max-w-2xl pb-7 pl-12 leading-relaxed text-graphite-600">
                        {item.answer}
                      </p>
                    </motion.div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
