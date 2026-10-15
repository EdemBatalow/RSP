'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from 'framer-motion';

import { RoofArray, RoofGrid, RoofZoneOutline } from '@/components/roof/RoofArray';
import { DEMO_SURFACE, RoofSurface, RoofSurfaceTop } from '@/components/roof/RoofSurface';
import { installOrder, panelGrid, projector } from '@/components/roof/perspective';
import { LineReveal, Rise, timing } from '@/components/motion/Reveal';
import { ButtonLink } from '@/components/ui/Button';
import { ChapterHead } from '@/components/ui/Primitives';
import { cn } from '@/lib/cn';
import { HYBRID, SITE } from '@/lib/example';
import { num, panelsWord } from '@/lib/format';

/**
 * Глава 02. Проверка на реальном скате.
 *
 * Глава 01 закончилась вопросом: пять модулей посчитаны — встанут ли они на
 * крышу. Здесь на него отвечают, и отвечают тем же инструментом, который
 * получит пользователь: подложка, область, сетка посадочных мест и модули —
 * это ровно те же компоненты, что и в редакторе. Витрина не может разойтись
 * с продуктом, потому что рисуется его же кодом.
 *
 * Прокрутка ведёт проект по стадиям: снимок → область → свободные места →
 * установка модулей → готовый результат. Композиция намеренно отличается от
 * главы 01: там был лист расчёта справа от текста, здесь рабочее поле шире
 * колонки набора и подписи живут прямо на нём — как в самом инструменте.
 *
 * Числа — из того же примера: пять модулей закрывают расчёт, а на скате
 * остаётся ещё девять свободных мест. Это и есть содержательный ответ:
 * крыша здесь не ограничивает станцию.
 */

const TARGET = HYBRID.panelCount;

const STEPS = [
  { key: 'photo', label: 'Снимок', text: 'Фото ската — сверху или под углом с земли.' },
  { key: 'zone', label: 'Область', text: 'Четыре угла по краям кровли задают рабочую плоскость.' },
  { key: 'grid', label: 'Места', text: 'Посадочные места — по реальным габаритам модуля.' },
  { key: 'install', label: 'Монтаж', text: 'Модули встают от карниза вверх — как при монтаже.' },
  { key: 'done', label: 'Проект', text: 'Готовая раскладка: мощность, площадь, выработка.' },
] as const;

export function ChapterRoof() {
  const reduced = useReducedMotion();
  const trackRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState(0);
  const [filled, setFilled] = useState(0);

  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ['start start', 'end end'],
  });

  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    const nextPhase = p < 0.14 ? 0 : p < 0.32 ? 1 : p < 0.46 ? 2 : p < 0.76 ? 3 : 4;
    setPhase((current) => (current === nextPhase ? current : nextPhase));

    const ramp = Math.max(0, Math.min(1, (p - 0.46) / 0.26));
    const next = nextPhase >= 4 ? TARGET : Math.round(ramp * TARGET);
    setFilled((current) => (current === next ? current : next));
  });

  /* ---------------------------------------------------------- геометрия */

  const map = projector(DEMO_SURFACE.roof);
  const grid = panelGrid({
    widthM: DEMO_SURFACE.widthM,
    slopeM: DEMO_SURFACE.slopeM,
    panelWidthMm: 1134,
    panelHeightMm: 2278,
    orientation: 'portrait',
  });
  const ordered = installOrder(grid.cells);
  const placed = ordered.slice(0, TARGET);
  const free = ordered.slice(TARGET);

  const showZone = phase >= 1;
  const showGrid = phase >= 2;
  const showPanels = phase >= 3;
  const done = phase >= 4;

  return (
    <section id="roof" className="scroll-mt-24 pt-16 pb-20 md:pt-20 md:pb-28">
      <div className="shell">
        <div className="grid-12 gap-y-6">
          <div className="col-span-12 lg:col-span-5">
            <ChapterHead index="02" label="Крыша">
              <LineReveal
                as="h2"
                className="type-headline mt-6 text-graphite-900"
                lines={['Проверка', <>на реальном скате</>]}
              />
            </ChapterHead>
          </div>
          <div className="col-span-12 lg:col-span-6 lg:col-start-7 lg:self-end">
            <Rise delay={0.15}>
              <p className="type-lede measure text-graphite-600">
                Загрузите фото крыши и подведите рамку к краям ската. Дальше редактор разложит
                модули сам — по перспективе кровли, а не прямоугольниками поверх снимка.
              </p>
            </Rise>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------- рабочее поле и прокрутка */}
      <div ref={trackRef} className="relative mt-10 h-[230vh] md:mt-14 md:h-[300vh]">
        <div className="sticky top-20 md:top-24">
          <div className="shell-wide">
            <figure className="relative overflow-hidden border border-[var(--rule)] bg-graphite-900">
              {/* Пропорции кадра меняются по ширине экрана: при slice видимая
                  доля сцены равна отношению сторон кадра к отношению сторон
                  сцены, поэтому «высокий» кадр на телефоне срезал бы скат по
                  краям. Ближе к квадрату — и скат помещается целиком. */}
              <div className="aspect-5/4 sm:aspect-16/9 lg:aspect-auto lg:h-[62vh]">
                <svg
                  viewBox={`0 0 ${DEMO_SURFACE.width} ${DEMO_SURFACE.height}`}
                  preserveAspectRatio="xMidYMid slice"
                  className="h-full w-full"
                  role="img"
                  aria-label={`Раскладка ${TARGET} солнечных модулей на скате крыши в редакторе SolarCalc Pro`}
                >
                  <RoofSurface />

                  {showZone && (
                    <motion.g
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={timing(reduced, 0.6)}
                    >
                      <path
                        d={`M0,0H${DEMO_SURFACE.width}V${DEMO_SURFACE.height}H0Z M${DEMO_SURFACE.roof
                          .map((p) => `${p.x},${p.y}`)
                          .join('L')}Z`}
                        fillRule="evenodd"
                        fill="rgba(13,19,16,0.26)"
                      />
                      <RoofZoneOutline quad={DEMO_SURFACE.roof} strokeScale={1.6} />
                    </motion.g>
                  )}

                  {showGrid && (
                    <motion.g
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={timing(reduced, 0.5)}
                    >
                      <RoofGrid map={map} cells={done ? free : ordered} strokeScale={1.6} />
                    </motion.g>
                  )}

                  {showPanels && (
                    <RoofArray
                      map={map}
                      cells={placed}
                      visible={done ? TARGET : filled}
                      strokeScale={1.6}
                    />
                  )}

                  <RoofSurfaceTop />
                </svg>
              </div>

              {/* ----------------------------------------------------- накладки */}
              <div className="pointer-events-none absolute inset-0 hidden flex-col justify-between p-3 sm:flex md:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Chip>
                    {num(DEMO_SURFACE.widthM, 1)} × {num(DEMO_SURFACE.slopeM, 1)} м ·{' '}
                    {num(DEMO_SURFACE.widthM * DEMO_SURFACE.slopeM, 0)} м² ската
                  </Chip>
                  <Chip>
                    уклон {SITE.usedTilt}° · {SITE.azimuthLabel}
                  </Chip>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3">
                  {/* Подписи стадий лежат стопкой: активная проявляется, остальные
                      гасятся — так же, как листы в главе 01. */}
                  <div className="relative h-16 min-w-0 flex-1 sm:h-12">
                    {STEPS.map((step, index) => (
                      <motion.div
                        key={step.key}
                        className="absolute bottom-0 left-0 max-w-md"
                        aria-hidden={index !== phase}
                        initial={false}
                        animate={{ opacity: index === phase ? 1 : 0 }}
                        transition={timing(reduced, 0.35)}
                      >
                        <div className="type-index mb-1.5 text-green-300">
                          0{index + 1} · {step.label}
                        </div>
                        <p className="max-w-sm rounded-[var(--radius-sm)] bg-graphite-900/78 px-2.5 py-1.5 text-[0.8125rem] leading-snug text-paper-100">
                          {step.text}
                        </p>
                      </motion.div>
                    ))}
                  </div>

                  <Chip tone={showPanels ? 'green' : 'neutral'}>
                    {showPanels
                      ? `${done ? TARGET : filled} из ${ordered.length} мест занято`
                      : `${ordered.length} мест на скате`}
                  </Chip>
                </div>
              </div>

              {/* полоса хода истории */}
              <div className="absolute inset-x-0 top-0 h-[3px] bg-white/10" aria-hidden>
                <div
                  className="h-full bg-green-500 transition-[width] duration-300 ease-[var(--ease-swift)]"
                  style={{ width: `${((phase + 1) / STEPS.length) * 100}%` }}
                />
              </div>
            </figure>

            {/* На узком экране подписи уходят под кадр: поверх снимка они
                наезжали друг на друга и на счётчик, а читать их всё равно
                приходилось дольше, чем смотреть на сам скат. */}
            <div className="mt-3 flex items-start justify-between gap-3 sm:hidden">
              <div className="min-w-0">
                <div className="type-index text-green-700">
                  0{phase + 1} · {STEPS[phase].label}
                </div>
                <p className="type-small mt-1.5 text-graphite-600">{STEPS[phase].text}</p>
              </div>
              <span className="numeric shrink-0 rounded-[var(--radius-sm)] bg-paper-200 px-2.5 py-1.5 text-[0.75rem] text-graphite-700">
                {showPanels ? `${done ? TARGET : filled} / ${ordered.length}` : ordered.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------------- итог главы */}
      <div className="shell mt-12 md:mt-16">
        <div className="grid-12 items-end gap-y-8 border-t border-[var(--rule)] pt-7">
          <div className="col-span-12 lg:col-span-5">
            <p className="type-lede max-w-md text-graphite-700">
              Пять модулей закрывают расчёт этого дома, и на скате остаётся ещё{' '}
              {ordered.length - TARGET} свободных мест. Крыша здесь не ограничивает станцию —
              ограничивает потребление.
            </p>
            <ButtonLink href="/calculator/roof" size="lg" className="mt-6">
              Открыть редактор крыши
              <ArrowRight size={16} />
            </ButtonLink>
          </div>

          <dl className="col-span-12 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 lg:col-span-6 lg:col-start-7">
            <Figure term="Модулей" value={`${TARGET}`} unit={panelsWord(TARGET)} />
            <Figure term="Мощность" value={num(HYBRID.arrayKw, 2)} unit="кВт" />
            <Figure term="Занято" value={num(HYBRID.areaM2, 1)} unit="м²" />
            <Figure term="Выработка" value={num(HYBRID.annualKwh)} unit="кВт·ч в год" />
          </dl>
        </div>

        <p className="type-small mt-6 text-graphite-500">
          На витрине показан демонстрационный скат. В редакторе на его месте — ваша фотография:
          область, посадочные места и модули считаются тем же кодом.{' '}
          <Link href="/calculator/roof" className="text-green-700 underline-offset-4 hover:underline">
            Попробовать
          </Link>
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ мелочи */

function Chip({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'green';
}) {
  return (
    <span
      className={cn(
        'numeric shrink-0 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[0.75rem] leading-none',
        tone === 'green' ? 'bg-green-600/90 text-paper-0' : 'bg-graphite-900/78 text-paper-100',
      )}
    >
      {children}
    </span>
  );
}

function Figure({ term, value, unit }: { term: string; value: string; unit: string }) {
  return (
    <div>
      <dt className="type-index text-graphite-500">{term}</dt>
      <dd className="mt-2">
        <span className="type-figure-sm text-graphite-900">{value}</span>
        <span className="type-small mt-1 block text-graphite-500">{unit}</span>
      </dd>
    </div>
  );
}
