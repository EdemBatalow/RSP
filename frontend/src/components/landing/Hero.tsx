'use client';

import { ArrowRight } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import type { CSSProperties } from 'react';

import { HouseScene, LABELS } from '@/components/landing/HouseScene';
import { Counter, DropRule, LineReveal, MaskReveal, Rise, timing } from '@/components/motion/Reveal';
import { ButtonLink, TextLink } from '@/components/ui/Button';
import { HYBRID, SITE } from '@/lib/example';

/**
 * Первый экран.
 *
 * Композиция слоёная и несимметричная: чертёж занимает широкое поле справа и
 * уходит за край макета, заголовок лежит поверх его тихой левой части, а данные
 * приколоты выносками к конкретным точкам дома. Классической схемы
 * «текст слева — картинка справа» здесь нет: слои пересекаются.
 *
 * Числа — не украшение. Три выноски образуют цепочку расчёта:
 * солнце над скатом → мощность массива → годовая выработка. Четвёртое звено,
 * потребление дома, вынесено в нижнюю полосу и служит переходом: глава 01
 * начинается ровно с него. Значения взяты из фактического вывода расчётного
 * ядра для дома под Симферополем, а не подобраны для вида.
 *
 * На узком экране композиция не сжимается, а перестраивается: чертёж поднимается
 * сразу под заголовок, чтобы первый экран не превращался в простыню текста, а
 * выноски из приколотых к чертежу становятся строками под ним. Порядок задан
 * через `display: contents` — на десктопе текстовая колонка остаётся одной
 * ячейкой сетки, на узком её части становятся самостоятельными элементами и
 * получают свой порядок.
 *
 * Появление идёт по слоям: фон → чертёж → заголовок → текст → действия →
 * данные. Вход привязан к загрузке, а не к попаданию в кадр: экран находится
 * над сгибом.
 */

const SCENE_DELAY = 0.15;
interface Callout {
  key: string;
  label: string;
  value: number;
  digits: number;
  unit: string;
  bar: string;
  position: { left: string; top: string };
  delay: number;
}

const CALLOUTS: Callout[] = [
  {
    key: 'sun',
    label: 'Приход на скат',
    value: SITE.annualPoa,
    digits: 0,
    unit: 'кВт·ч/м² в год',
    bar: 'bg-amber-500',
    position: LABELS.sun,
    delay: 1.2,
  },
  {
    key: 'array',
    label: 'Массив',
    value: HYBRID.arrayKw,
    digits: 2,
    unit: `кВт · ${HYBRID.panelCount} модулей`,
    bar: 'bg-graphite-700',
    position: LABELS.array,
    delay: 1.32,
  },
  {
    key: 'output',
    label: 'Годовая выработка',
    value: HYBRID.annualKwh,
    digits: 0,
    unit: 'кВт·ч в год',
    bar: 'bg-green-600',
    position: LABELS.output,
    delay: 1.44,
  },
];

const META = ['Расчёт за 2 минуты', 'Без регистрации', 'Оборудование с ценами'];

export function Hero() {
  const reduced = useReducedMotion();

  return (
    /* Изображение справа намеренно уходит за край макета, и обрезает его сама
       секция: тогда страница не получает лишней ширины и её нечем сдвинуть
       вбок. `clip` вместо `hidden` — он не создаёт контейнера прокрутки. */
    <section className="relative [overflow-x:clip]" aria-labelledby="hero-title">
      {/* ---------- фон: первый слой появления ---------- */}
      <motion.div
        className="absolute inset-0 overflow-hidden"
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={timing(reduced, 1.2)}
      >
        <div className="sunwash absolute inset-0" />
        <div className="grid-paper absolute inset-0 opacity-40" />
      </motion.div>

      <div className="shell relative">
        <div className="grid-12 items-center pt-24 pb-10 md:pt-32 lg:pt-36 lg:pb-14">
          {/* Колонка текста: на десктопе одна ячейка сетки, на узком экране
              её части расходятся по порядку вокруг чертежа. */}
          <div className="contents lg:relative lg:z-10 lg:col-[1/7] lg:row-start-1 lg:block">
            <div className="order-1 col-span-12">
              <Rise immediate delay={0.32}>
                <div className="flex items-center gap-3">
                  <span className="h-px w-10 shrink-0 bg-green-600" aria-hidden />
                  <span className="type-index text-green-700">
                    Проектирование СЭС
                    <span className="hidden sm:inline"> · Крым и юг России</span>
                  </span>
                </div>
              </Rise>

              <LineReveal
                as="h1"
                id="hero-title"
                immediate
                delay={0.4}
                className="type-statement mt-7 text-graphite-900"
                lineClassName="pr-[0.14em]"
                lines={[
                  'Спроектируйте',
                  <>солнечную станцию</>,
                  <em key="own" className="italic text-green-700">
                    для своего дома
                  </em>,
                ]}
              />
            </div>

            <div className="order-3 col-span-12 mt-10 lg:mt-7">
              <Rise immediate delay={0.85}>
                <p className="type-lede max-w-lg text-graphite-600">
                  Не прикидка «на глаз» и не типовой комплект. Расчёт идёт от ваших приборов и
                  вашей крыши — до мощности массива, ёмкости аккумуляторов, модели инвертора и
                  раскладки модулей на скате.
                </p>
              </Rise>

              <Rise immediate delay={0.98}>
                <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
                  <ButtonLink href="/calculator" size="lg">
                    Рассчитать станцию
                    <ArrowRight
                      size={16}
                      className="transition-transform duration-300 ease-[var(--ease-reveal)] group-hover/btn:translate-x-1"
                    />
                  </ButtonLink>
                  <TextLink href="#process">Посмотреть пример расчёта</TextLink>
                </div>
              </Rise>

              <Rise immediate delay={1.1}>
                <ul className="mt-8 flex flex-wrap gap-x-2 gap-y-1">
                  {META.map((item, index) => (
                    <li key={item} className="type-small text-graphite-500">
                      {index > 0 && (
                        <span className="mr-2 text-graphite-300" aria-hidden>
                          ·
                        </span>
                      )}
                      {item}
                    </li>
                  ))}
                </ul>
              </Rise>
            </div>
          </div>

          {/* ---------- чертёж и данные ---------- */}
          <figure className="order-2 col-span-12 mt-9 lg:col-[6/13] lg:row-start-1 lg:mt-0 lg:-mr-[6vw] xl:-mr-[9vw]">
            <div className="relative">
              <MaskReveal
                immediate
                direction="up"
                delay={SCENE_DELAY}
                duration={1.25}
                /* Во всю ширину экрана только на телефоне: на планшете чертёж
                   выравнивается по той же оси, что и заголовок. */
                className="-mx-[var(--gutter)] aspect-6/5 overflow-hidden sm:mx-0 sm:aspect-3/2 lg:aspect-[10/7]"
              >
                <HouseScene delay={SCENE_DELAY} />
              </MaskReveal>

              {/* Подписи живут в HTML: настоящий текст, доступный скринридеру.
                  На широком экране они приколоты к точкам чертежа координатами
                  из HouseScene, на узком — становятся строками под ним. */}
              <dl className="mt-5 grid grid-cols-1 gap-2 lg:pointer-events-none lg:absolute lg:inset-0 lg:mt-0 lg:block lg:gap-0">
                {CALLOUTS.map((callout) => (
                  <motion.div
                    key={callout.key}
                    style={
                      {
                        '--cx': callout.position.left,
                        '--cy': callout.position.top,
                      } as CSSProperties
                    }
                    className="flex items-stretch gap-3 border border-[var(--rule)] bg-paper-0 py-2.5 pr-4 lg:absolute lg:top-[var(--cy)] lg:left-[var(--cx)] lg:w-max lg:-translate-y-1/2 lg:shadow-[var(--lift-sm)]"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={timing(reduced, 0.7, callout.delay)}
                  >
                    <span className={`w-[3px] shrink-0 ${callout.bar}`} aria-hidden />
                    <div className="flex w-full items-center justify-between gap-3 lg:block">
                      <dt className="type-index text-graphite-500">{callout.label}</dt>
                      <dd className="flex items-baseline gap-1.5 lg:mt-1.5">
                        <span
                          className="text-[1.375rem] leading-none tracking-[-0.02em] text-graphite-900 tabular-nums"
                          style={{ fontFamily: 'var(--font-editorial)' }}
                        >
                          <Counter
                            immediate
                            to={callout.value}
                            digits={callout.digits}
                            delay={callout.delay}
                            duration={1000}
                          />
                        </span>
                        <span className="type-small text-graphite-500">{callout.unit}</span>
                      </dd>
                    </div>
                  </motion.div>
                ))}
              </dl>
            </div>

            <figcaption className="sr-only">
              Пример расчёта: дом под Симферополем, скат на юго-восток с уклоном 30°, массив из
              пяти модулей по 550 Вт.
            </figcaption>
          </figure>
        </div>
      </div>

      {/* ---------- переход в главу 01 ---------- */}
      <div className="relative">
        <div className="shell relative">
          <div className="grid-12 items-end gap-y-6 border-t border-[var(--rule)] pt-7 pb-14 md:pb-16">
            {/* Полоса перехода — последний слой появления. Без этого она
                оказывалась на экране раньше заголовка: на высоте 900 px она
                видна сразу, а собственной анимации у неё не было. */}
            <Rise immediate delay={1.6} className="col-span-12 sm:col-span-7 lg:col-span-5">
              <div className="type-index text-graphite-500">Дальше · глава 01</div>
              <p className="type-lede mt-3 max-w-sm text-graphite-700">
                Расчёт начинается не с панелей, а с дома.
              </p>
            </Rise>

            <Rise
              immediate
              delay={1.68}
              className="col-span-12 sm:col-span-5 sm:text-right lg:col-span-4 lg:col-start-8"
            >
              <div className="type-index text-graphite-500">Потребление примера</div>
              <div className="mt-2 flex items-baseline gap-2 sm:justify-end">
                <span className="type-figure-sm text-graphite-900">
                  <Counter immediate to={SITE.dailyKwh} digits={2} delay={1.75} duration={1000} />
                </span>
                <span className="type-small text-graphite-500">кВт·ч в сутки</span>
              </div>
            </Rise>
          </div>

          {/* Линия уходит в следующую секцию по левой оси текста — той же, на
              которой стоят заголовок и начало главы 01. Взгляд идёт по одному
              рельсу, и стык секций не обрывается. */}
          <DropRule className="absolute bottom-0 left-[var(--gutter)] h-20 translate-y-full" />
        </div>
      </div>
    </section>
  );
}
