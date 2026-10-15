'use client';

import {
  motion,
  useInView,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { HouseScene, ROOF_AREA_M2 } from '@/components/landing/HouseScene';
import { Counter, DropRule, LineReveal, Rise, timing } from '@/components/motion/Reveal';
import { ChapterHead } from '@/components/ui/Primitives';
import { cn } from '@/lib/cn';
import { HYBRID, LOAD_PROFILE, MONTHLY_POA, ON_GRID, SITE } from '@/lib/example';
import { MONTHS_SHORT, num } from '@/lib/format';

/**
 * Глава 01. Как из дома получается станция.
 *
 * Секция построена как заполняющийся лист расчёта, а не как «шаг 1 — шаг 2 —
 * шаг 3». Слева этапы прокручиваются обычным текстом, справа стоит липкий лист,
 * на котором тот же дом достраивается слой за слоем: сначала объект, потом
 * солнце над ним, потом модули на скате. Данные в листе сменяются вместе с
 * этапом, поэтому читатель видит не описание процесса, а сам процесс.
 *
 * Все числа — один и тот же дом под Симферополем, тот же, что в первом экране.
 * Ни одно значение не выдумано ради вида: это вывод расчётного ядра, и цепочка
 * сходится — потребление 7,96 кВт·ч в сутки даёт массив 2,75 кВт, а он даёт
 * 3 012 кВт·ч в год, что и перекрывает годовые 2 905 кВт·ч.
 *
 * На узком экране липкий лист не используется: этапы идут подряд, и у каждого
 * свой визуал сразу под текстом — шаг, картинка, данные, следующий шаг.
 */

type StageKey = 'object' | 'load' | 'sun' | 'system' | 'result';

interface Stage {
  key: StageKey;
  index: string;
  label: string;
  title: ReactNode[];
  text: string;
  caption: string;
}

const STAGES: Stage[] = [
  {
    key: 'object',
    index: '01',
    label: 'Дом',
    title: ['Сначала — объект,', <>а не панели</>],
    text: 'Скат, его площадь, ориентация по сторонам света и уклон. Эти величины определяют, сколько солнца вообще способно попасть на вашу крышу, — ещё до всякой электрики.',
    caption: 'Объект: одноэтажный дом 9 × 6,5 м, односкатная кровля.',
  },
  {
    key: 'load',
    index: '02',
    label: 'Потребление',
    title: ['Что дом', <>расходует за сутки</>],
    text: 'Дальше — приборы: сколько каждый съедает за сутки и какой ток берёт при пуске. Из первого вырастают мощность массива и ёмкость аккумуляторов, из второго — мощность инвертора.',
    caption: 'Справочник из 40 типовых приборов или ручной ввод из квитанции.',
  },
  {
    key: 'sun',
    index: '03',
    label: 'Солнце',
    title: ['Сколько приходит', <>именно на этот скат</>],
    text: 'Приход считается по широте объекта: склонение Солнца, длина дня, разделение радиации на прямую и рассеянную, перенос на наклонную плоскость. Отклонение ската от оптимального даёт потери — они идут отдельной строкой, а не прячутся в запасе.',
    caption: 'Профили инсоляции откалиброваны по PVGIS; расхождение по году — 4 %.',
  },
  {
    key: 'system',
    index: '04',
    label: 'Расчёт',
    title: ['Здесь величины', <>сходятся</>],
    text: 'Потребление и запас автономности задают батарейный блок, приход на скат — мощность массива, пиковая и пусковая нагрузка — инвертор. Ёмкость считается по полезной энергии: с учётом глубины разряда и КПД цикла, а не по табличным ампер-часам.',
    caption: 'Гибридная схема, LiFePO₄ заменён на AGM по наличию в каталоге.',
  },
  {
    key: 'result',
    index: '05',
    label: 'Станция',
    title: ['И получается', <>станция</>],
    text: `Пять модулей по ${HYBRID.panelPowerW} Вт, батарейный блок и гибридный инвертор. Выработка перекрывает годовое потребление. Тот же дом без аккумуляторов даёт ${num(ON_GRID.annualKwh)} кВт·ч и окупается за ${num(ON_GRID.paybackYears, 1)} года вместо ${num(HYBRID.paybackYears, 1)} — разницу создаёт именно батарейный блок.`,
    caption: 'Состав комплекта собирается из действующего каталога, с ценами.',
  },
];

/* --------------------------------------------------------------- утилиты */

/**
 * Запоминает первое попадание в кадр. Графики в липком листе должны
 * вычерчиваться один раз, а не переигрывать анимацию при каждом проходе мимо.
 */
function useLatch(value: boolean) {
  const [latched, setLatched] = useState(false);
  useEffect(() => {
    if (value) setLatched(true);
  }, [value]);
  return latched;
}

/* ---------------------------------------------------------- листы данных */

/** Строка «термин — значение» на волосяной линейке. Базовый приём всех листов. */
function DataRow({
  term,
  value,
  note,
  shown,
  delay,
}: {
  term: string;
  value: string;
  note?: string;
  shown: boolean;
  delay: number;
}) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      className="flex items-baseline justify-between gap-4 border-b border-[var(--rule)] py-3 last:border-0"
      initial={{ opacity: 0, y: 10 }}
      animate={shown ? { opacity: 1, y: 0 } : undefined}
      transition={timing(reduced, 0.6, delay)}
    >
      <span className="type-body text-graphite-500">{term}</span>
      <span className="shrink-0 text-right">
        <span className="numeric block whitespace-nowrap text-[0.9375rem] text-graphite-900">
          {value}
        </span>
        {note && (
          <span className="type-small block whitespace-nowrap text-graphite-400">{note}</span>
        )}
      </span>
    </motion.div>
  );
}

function ObjectSheet({ active }: { active: boolean }) {
  const shown = useLatch(active);
  const rows = [
    { term: 'Площадь ската', value: `${num(ROOF_AREA_M2, 0)} м²` },
    { term: 'Ориентация', value: SITE.azimuthLabel },
    { term: 'Уклон ската', value: `${SITE.usedTilt}°` },
    { term: 'Оптимальный уклон', value: `${SITE.optimalTilt}°`, note: 'для этой широты' },
  ];

  return (
    <div>
      <div className="type-index text-graphite-500">Что известно об объекте</div>
      <div className="mt-4">
        {rows.map((row, index) => (
          <DataRow key={row.term} {...row} shown={shown} delay={0.1 + index * 0.08} />
        ))}
      </div>
    </div>
  );
}

function LoadSheet({ active }: { active: boolean }) {
  const shown = useLatch(active);
  const reduced = useReducedMotion();
  const max = Math.max(...LOAD_PROFILE.map((item) => item.kwh));

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="type-index text-graphite-500">Приборы дома</span>
        <span className="type-index text-graphite-400">кВт·ч в сутки</span>
      </div>

      <ul className="mt-4">
        {LOAD_PROFILE.map((item, index) => (
          <motion.li
            key={item.name}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-[var(--rule)] py-2"
            initial={{ opacity: 0, y: 8 }}
            animate={shown ? { opacity: 1, y: 0 } : undefined}
            transition={timing(reduced, 0.5, 0.08 + index * 0.06)}
          >
            <span className="truncate text-[0.875rem] text-graphite-700">{item.name}</span>
            <span className="flex items-center gap-3">
              <span className="h-1 w-16 bg-paper-200 sm:w-20">
                <motion.span
                  className="block h-full origin-left bg-green-500"
                  initial={{ scaleX: 0 }}
                  animate={
                    shown ? { scaleX: item.kwh / max } : undefined
                  }
                  transition={timing(reduced, 0.8, 0.2 + index * 0.06)}
                />
              </span>
              <span className="numeric w-10 text-right text-[0.875rem] text-graphite-900">
                {num(item.kwh, 2)}
              </span>
            </span>
          </motion.li>
        ))}
      </ul>

      <motion.div
        className="mt-4 flex items-baseline justify-between gap-3"
        initial={{ opacity: 0 }}
        animate={shown ? { opacity: 1 } : undefined}
        transition={timing(reduced, 0.6, 0.6)}
      >
        <span className="type-index text-graphite-500">Всего за сутки</span>
        <span className="flex items-baseline gap-1.5">
          <span className="type-figure-sm text-green-700">
            {shown ? <Counter immediate to={SITE.dailyKwh} digits={2} duration={900} /> : '0,00'}
          </span>
          <span className="type-small text-graphite-500">кВт·ч</span>
        </span>
      </motion.div>
    </div>
  );
}

function SunSheet({ active }: { active: boolean }) {
  const shown = useLatch(active);
  const reduced = useReducedMotion();
  const max = Math.max(...MONTHLY_POA);

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="type-index text-graphite-500">Приход на плоскость</span>
        <span className="type-index text-graphite-400">кВт·ч/м² в сутки</span>
      </div>

      {/* Столбец лежит во вложенном flex-1 с определённой высотой: процентная
          высота внутри колонки с авто-высотой не разрешается и полоса
          схлопывается в ноль. */}
      <div className="mt-5 flex h-32 gap-1.5">
        {MONTHLY_POA.map((value, index) => (
          <div key={index} className="flex h-full flex-1 flex-col items-center gap-2">
            <div className="flex w-full flex-1 items-end">
              <motion.div
                className="w-full origin-bottom"
                style={{
                  height: `${Math.max(4, (value / max) * 100)}%`,
                  background:
                    index >= 4 && index <= 8
                      ? 'var(--color-amber-500)'
                      : 'var(--color-cyan-500)',
                }}
                initial={{ scaleY: 0 }}
                animate={shown ? { scaleY: 1 } : undefined}
                transition={timing(reduced, 0.75, 0.1 + index * 0.045)}
              />
            </div>
            <span className="type-index text-[0.5rem] text-graphite-400">
              {MONTHS_SHORT[index]}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <DataRow
          term="Приход на плоскость"
          value={`${num(SITE.annualPoa)} кВт·ч/м²`}
          note="в год"
          shown={shown}
          delay={0.65}
        />
        <DataRow
          term="Потери от уклона"
          value={`${num(SITE.tiltLossPercent, 1)} %`}
          shown={shown}
          delay={0.73}
        />
      </div>
    </div>
  );
}

function SystemSheet({ active }: { active: boolean }) {
  const shown = useLatch(active);
  const reduced = useReducedMotion();

  const parts = [
    {
      name: 'Массив',
      value: `${num(HYBRID.arrayKw, 2)} кВт`,
      spec: `${HYBRID.panelCount} × ${HYBRID.panelPowerW} Вт · ${num(HYBRID.areaM2, 1)} м²`,
    },
    {
      name: 'Аккумуляторы',
      value: `${num(HYBRID.batteryKwh, 1)} кВт·ч`,
      spec: `${HYBRID.batteryModules} × ${HYBRID.batteryModuleName}`,
    },
    {
      name: 'Инвертор',
      value: `${num(HYBRID.inverterKw, 1)} кВт`,
      spec: 'гибридный · шина 48 В',
    },
  ];

  return (
    <div>
      <div className="type-index text-graphite-500">Из чего собирается станция</div>

      <div className="relative mt-4 pl-5">
        {/* Вертикаль слева вычерчивается сверху вниз — состав собирается по
            порядку, а не появляется готовым списком. */}
        <motion.span
          className="absolute top-1 bottom-1 left-0 w-px origin-top bg-green-400"
          aria-hidden
          initial={{ scaleY: 0 }}
          animate={shown ? { scaleY: 1 } : undefined}
          transition={timing(reduced, 0.9, 0.1)}
        />

        {parts.map((part, index) => (
          <motion.div
            key={part.name}
            className="relative border-b border-[var(--rule)] py-3.5 last:border-0"
            initial={{ opacity: 0, x: -10 }}
            animate={shown ? { opacity: 1, x: 0 } : undefined}
            transition={timing(reduced, 0.6, 0.28 + index * 0.14)}
          >
            <span
              className="absolute top-[1.35rem] -left-5 h-px w-3 bg-green-400"
              aria-hidden
            />
            <div className="flex items-baseline justify-between gap-4">
              <span className="type-body text-graphite-700">{part.name}</span>
              <span className="numeric text-[1.0625rem] text-graphite-900">{part.value}</span>
            </div>
            <div className="type-small mt-1 text-graphite-400">{part.spec}</div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function ResultSheet({ active }: { active: boolean }) {
  const shown = useLatch(active);

  return (
    <div>
      <div className="type-index text-graphite-500">Что получилось</div>

      <Rise immediate={shown} delay={0.12}>
        <div className="mt-5">
          <div className="type-index text-graphite-400">Годовая выработка</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="type-figure text-green-700">
              {shown ? <Counter immediate to={HYBRID.annualKwh} duration={1100} /> : '0'}
            </span>
            <span className="type-small text-graphite-500">кВт·ч</span>
          </div>
        </div>
      </Rise>

      <div className="mt-5">
        <DataRow
          term="Покрытие потребления"
          value={`${num(HYBRID.coveragePercent, 1)} %`}
          note={`из ${num(SITE.annualConsumption)} кВт·ч в год`}
          shown={shown}
          delay={0.5}
        />
        <DataRow
          term="Площадь панелей"
          value={`${num(HYBRID.areaM2, 1)} м²`}
          note={`из ${num(ROOF_AREA_M2, 0)} м² ската`}
          shown={shown}
          delay={0.58}
        />
      </div>
    </div>
  );
}

/** Один визуал на этап — используется и в липком листе, и в мобильной ленте. */
function StageSheet({ stage, active }: { stage: StageKey; active: boolean }) {
  switch (stage) {
    case 'object':
      return <ObjectSheet active={active} />;
    case 'load':
      return <LoadSheet active={active} />;
    case 'sun':
      return <SunSheet active={active} />;
    case 'system':
      return <SystemSheet active={active} />;
    case 'result':
      return <ResultSheet active={active} />;
  }
}

/* ------------------------------------------------------------ ход этапов */

/** Шкала этапов в шапке листа: сколько пройдено и где мы сейчас. */
function StageRail({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-3" aria-hidden>
      <div className="flex items-center gap-1.5">
        {STAGES.map((stage, index) => (
          <span
            key={stage.key}
            className={cn(
              'transition-all duration-500',
              index === current
                ? 'h-[3px] w-6 bg-green-600'
                : index < current
                  ? 'h-px w-6 bg-graphite-400'
                  : 'h-px w-6 bg-[var(--rule)]',
            )}
          />
        ))}
      </div>
      <span className="numeric text-[0.6875rem] text-graphite-500">
        {STAGES[current].index} / {STAGES[STAGES.length - 1].index}
      </span>
    </div>
  );
}

/* -------------------------------------------------------------- переход */

/**
 * Пять модулей из расчёта, показанные сверху. Тот же массив, что стоял на
 * аксонометрии, разложен в план — и в этом виде переходит в следующую главу,
 * где его нужно разместить на настоящем скате.
 */
function ArrayPlan() {
  const reduced = useReducedMotion();
  const width = 34;
  const height = 68;
  const gap = 4;

  return (
    <svg
      viewBox={`-4 -4 ${5 * width + 4 * gap + 8} ${height + 8}`}
      className="w-40"
      role="img"
      aria-label="План массива: пять модулей в ряд"
    >
      {Array.from({ length: 5 }, (_, index) => (
        <motion.g
          key={index}
          initial={{ opacity: 0, y: 6 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-10% 0px -10% 0px' }}
          transition={timing(reduced, 0.5, 0.1 + index * 0.07)}
        >
          <rect
            x={index * (width + gap)}
            y={0}
            width={width}
            height={height}
            fill="var(--color-graphite-800)"
            stroke="var(--color-cyan-500)"
            strokeWidth="0.8"
          />
          <line
            x1={index * (width + gap) + width / 2}
            y1={2}
            x2={index * (width + gap) + width / 2}
            y2={height - 2}
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="0.7"
          />
        </motion.g>
      ))}
    </svg>
  );
}

/* ---------------------------------------------------------------- секция */

export function ChapterProcess() {
  const [current, setCurrent] = useState(0);
  const reduced = useReducedMotion();
  const stagesRef = useRef<HTMLDivElement>(null);

  /**
   * Активный этап считается от прогресса прокрутки колонки, а не от попадания
   * блока в полосу наблюдения: блок высотой в половину экрана пересекает полосу
   * задолго до того, как его текст дойдёт до середины, и лист успевал уйти
   * вперёд текста. Прогресс делится ровно на число этапов — переключение
   * происходит там, где блок проходит центр экрана.
   */
  const { scrollYProgress } = useScroll({
    target: stagesRef,
    offset: ['start center', 'end center'],
  });

  useMotionValueEvent(scrollYProgress, 'change', (progress) => {
    const next = Math.min(
      STAGES.length - 1,
      Math.max(0, Math.floor(progress * STAGES.length)),
    );
    setCurrent((prev) => (prev === next ? prev : next));
  });

  return (
    <section id="process" className="relative scroll-mt-24 pt-14 pb-12 md:pt-20 md:pb-16">
      <div className="shell relative">
        {/* ---------- шапка главы ---------- */}
        <div className="grid-12 gap-y-6">
          <div className="col-span-12 lg:col-span-5">
            <ChapterHead index="01" label="Процесс">
              <LineReveal
                as="h2"
                className="type-headline mt-6 text-graphite-900"
                lines={['Как из дома', <>получается станция</>]}
              />
            </ChapterHead>
          </div>
          <div className="col-span-12 lg:col-span-6 lg:col-start-7 lg:self-end">
            <Rise delay={0.15}>
              <p className="type-lede measure text-graphite-600">
                Расчёт идёт цепочкой, и каждое звено опирается на предыдущее. Ниже — тот же дом
                под Симферополем, что и на первом экране, посчитанный шаг за шагом.
              </p>
            </Rise>
          </div>
        </div>

        {/* ---------- этапы и лист ---------- */}
        <div className="grid-12 mt-14 md:mt-20">
          {/* левая колонка: этапы */}
          <div ref={stagesRef} className="col-span-12 lg:col-[1/6]">
            {STAGES.map((stage) => (
              <StageBlock key={stage.key} stage={stage} />
            ))}
          </div>

          {/* правая колонка: липкий лист расчёта */}
          <div className="col-span-12 hidden lg:col-[6/13] lg:block">
            {/* Лист держится по центру экрана, а не по его верху: активный этап
                    слева тоже проходит через середину, и пара «текст — лист»
                    читается на одной высоте. Нижняя граница не даёт листу
                    уехать под шапку на низких экранах. */}
              <div className="sticky top-[max(7rem,calc(50vh-15rem))]">
              <div className="border border-[var(--rule)] bg-paper-0 shadow-[var(--lift-sm)]">
                <div className="flex items-center justify-between gap-4 border-b border-[var(--rule)] px-5 py-3">
                  <span className="type-index text-graphite-500">
                    Лист расчёта · {SITE.location}
                  </span>
                  <StageRail current={current} />
                </div>

                <div className="grid grid-cols-[minmax(0,0.86fr)_minmax(0,1fr)]">
                  <div className="flex min-h-[360px] items-center border-r border-[var(--rule)] p-4">
                    <HouseScene
                      variant="plain"
                      showSun={current >= 2}
                      showPanels={current >= 4}
                    />
                  </div>

                  {/* Все листы лежат стопкой: активный проявляется, остальные
                      гасятся. Размонтирование дало бы скачок высоты и мигание
                      при каждой смене этапа. */}
                  <div className="relative h-[360px]">
                    {STAGES.map((stage, index) => (
                      <motion.div
                        key={stage.key}
                        className="absolute inset-0 overflow-hidden p-5"
                        aria-hidden={index !== current}
                        initial={false}
                        animate={{
                          opacity: index === current ? 1 : 0,
                          // Смещение не зависит от режима движения: иначе разметка
                          // сервера расходится с первой отрисовкой клиента. При
                          // reduced-motion переход длится ноль, и сдвига не видно.
                          y: index === current ? 0 : 8,
                        }}
                        transition={timing(reduced, 0.45)}
                        style={{ pointerEvents: index === current ? 'auto' : 'none' }}
                      >
                        <StageSheet stage={stage.key} active={index === current} />
                      </motion.div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-[var(--rule)] px-5 py-3">
                  <p className="type-small text-graphite-500">{STAGES[current].caption}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ---------- переход в главу о крыше ---------- */}
      <div className="shell relative mt-16 md:mt-24">
        <div className="grid-12 items-end gap-y-8 border-t border-[var(--rule)] pt-7">
          <div className="col-span-12 sm:col-span-7 lg:col-span-6">
            <div className="type-index text-graphite-500">Дальше · глава 02</div>
            <p className="type-lede mt-3 max-w-md text-graphite-700">
              Пять модулей — это пока расчёт. Осталось проверить, встанут ли они на ваш скат.
            </p>
          </div>

          <div className="col-span-12 sm:col-span-5 lg:col-span-4 lg:col-start-9">
            <div className="flex items-end justify-start gap-5 sm:justify-end">
              <div className="text-right">
                <div className="type-index text-graphite-500">Массив в плане</div>
                <div className="numeric mt-2 text-[0.9375rem] text-graphite-900">
                  {HYBRID.panelCount} × {HYBRID.panelPowerW} Вт
                </div>
                <div className="type-small text-graphite-400">{num(HYBRID.areaM2, 1)} м²</div>
              </div>
              <ArrayPlan />
            </div>
          </div>
        </div>

        <DropRule className="absolute bottom-0 left-[var(--gutter)] h-20 translate-y-full" />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ этап слева */

function StageBlock({ stage }: { stage: Stage }) {
  const ref = useRef<HTMLDivElement>(null);
  // Наблюдатель нужен только мобильной ленте: там визуал этапа стоит под
  // текстом и должен вычерчиваться, когда доходит до экрана.
  const inView = useInView(ref, { once: true, margin: '-15% 0px -15% 0px' });

  return (
    <div
      ref={ref}
      className="flex flex-col justify-center border-t border-[var(--rule)] py-10 first:border-t-0 first:pt-0 lg:min-h-[52vh] lg:border-t-0 lg:py-0"
    >
      <div className="flex items-baseline gap-4">
        <span className="type-index text-green-700">{stage.index}</span>
        <span className="type-index text-graphite-500">{stage.label}</span>
      </div>

      <LineReveal
        as="h3"
        className="type-chapter mt-4 text-graphite-900"
        lines={stage.title}
      />

      <Rise delay={0.12}>
        <p className="type-body measure mt-4 text-graphite-600">{stage.text}</p>
      </Rise>

      {/* Мобильная лента: у каждого этапа собственный визуал сразу под текстом.
          Чертёж дома показан только на первом и последнем этапе — в середине он
          повторялся бы без нового смысла. */}
      <div className="mt-7 lg:hidden">
        {(stage.key === 'object' || stage.key === 'result') && (
          <div className="mb-6 border border-[var(--rule)] bg-paper-50 p-2">
            <HouseScene
              variant="plain"
              showSun={stage.key === 'result'}
              showPanels={stage.key === 'result'}
              panelDelay={0.2}
            />
          </div>
        )}
        <div className="border border-[var(--rule)] bg-paper-0 p-4">
          <StageSheet stage={stage.key} active={inView} />
        </div>
        <p className="type-small mt-3 text-graphite-500">{stage.caption}</p>
      </div>
    </div>
  );
}
